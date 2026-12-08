"""LLM-Schätzung für Fuel — modusabhängig:

- **cloud** (Firebase/Cloud Run, `FUEL_LLM_MODE=cloud` oder auto-erkanng via
  `K_SERVICE`/`GAE_ENV`/`FUEL_CLOUD=1`): Vertex AI im GCP-Projekt
  (`GOOGLE_CLOUD_PROJECT`, default fitness-aos, `GOOGLE_CLOUD_LOCATION`,
  default europe-west4) — Credentials kommen dort vom Runtime-Service-Account.
- **local** (Laptop, dev/CLI): `vibe -p` (Vibe CLI, keyless) als primärer
  Schätzer, Backup: `claude -p` → `codex exec`. KEIN Gemini-API-Key, KEIN Vertex.

Geschätzte Werte werden nie erfunden: ohne funktionierenden Backend wird
LLMUnavailableError geworfen; Ergebnisse werden per Pydantic gegen das Schema
validiert.
"""
import json
import os
import shutil
import subprocess

from fuel.omega3 import OMEGA3_RULES
from fuel import claude_cli
from fuel import vibe_cli
from fuel.schemas.food import MealEntry
from fuel.schemas.catalog import SupplementEstimate

try:
    from google import genai
    from google.genai import types
    GENAI_AVAILABLE = True
except ImportError:
    GENAI_AVAILABLE = False
    genai = None
    types = None


class LLMUnavailableError(RuntimeError):
    """Raised when no real nutrition estimate can be produced."""

MODEL = os.getenv("FUEL_LLM_MODEL", "gemini-2.5-flash")
_CODEX_BIN = shutil.which("codex")
CLAUDE_TIMEOUT = int(os.getenv("FUEL_CLAUDE_TIMEOUT", "90"))
VIBE_TIMEOUT = int(os.getenv("FUEL_VIBE_TIMEOUT", "90"))
CODEX_TIMEOUT = int(os.getenv("FUEL_CODEX_TIMEOUT", "90"))


def llm_mode() -> str:
    """'cloud' oder 'local'. Explizit via FUEL_LLM_MODE, sonst auto: Cloud Run /
    GAE setzen K_SERVICE/GAE_ENV, lokal ist der Default 'local'."""
    m = os.getenv("FUEL_LLM_MODE", "").strip().lower()
    if m in ("cloud", "local"):
        return m
    if os.getenv("K_SERVICE") or os.getenv("GAE_ENV") or os.getenv("FUEL_CLOUD") == "1":
        return "cloud"
    return "local"


# ── Cloud: Vertex AI ─────────────────────────────────────────────────────────

_vertex_client = None


def _get_vertex_client():
    global _vertex_client
    if not GENAI_AVAILABLE:
        return None
    if _vertex_client is None:
        project = os.getenv("GOOGLE_CLOUD_PROJECT", "fitness-aos")
        location = os.getenv("GOOGLE_CLOUD_LOCATION", "europe-west4")
        _vertex_client = genai.Client(vertexai=True, project=project, location=location)
    return _vertex_client


def _generate_json_cloud(full_prompt: str, schema_cls) -> dict:
    client = _get_vertex_client()
    if client is None:
        raise LLMUnavailableError("cloud mode: google-genai/Vertex nicht verfügbar")
    response = client.models.generate_content(
        model=MODEL,
        contents=full_prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=schema_cls,
        ),
    )
    return json.loads(response.text)


# ── Local: CLI-Agenten (keyless) ─────────────────────────────────────────────


def _call_codex(prompt: str) -> dict:
    """Headless codex exec. Returns {ok, text, error} — cwd=/tmp gegen git-trust."""
    if not _CODEX_BIN:
        return {"ok": False, "error": "codex CLI not found"}
    try:
        result = subprocess.run(
            [_CODEX_BIN, "exec", "--skip-git-repo-check", prompt],
            capture_output=True,
            text=True,
            timeout=CODEX_TIMEOUT,
            cwd="/tmp",
            stdin=subprocess.DEVNULL,
        )
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": "timeout"}
    except OSError as e:
        return {"ok": False, "error": str(e)}
    if result.returncode != 0:
        return {"ok": False, "error": (result.stderr or "unknown").strip()[:200]}
    text = result.stdout.strip()
    if not text:
        return {"ok": False, "error": "empty output"}
    return {"ok": True, "text": text}


def _generate_json_local(full_prompt: str) -> dict | None:
    """Erster funktionierender lokaler CLI-Agent liefert das JSON-Objekt."""
    errors = []
    agents = []
    if vibe_cli.available():
        agents.append(("vibe", lambda: vibe_cli.call_vibe(full_prompt, timeout=VIBE_TIMEOUT, log_label="llm-estimate")))
    if claude_cli.available():
        agents.append(("claude", lambda: claude_cli.call_claude(full_prompt, timeout=CLAUDE_TIMEOUT, log_label="llm-estimate")))
    if _CODEX_BIN:
        agents.append(("codex", lambda: _call_codex(full_prompt)))
    for name, call in agents:
        res = call()
        if res.get("ok"):
            parsed = claude_cli._extract_json(res["text"])
            if parsed is not None:
                return parsed
            errors.append(f"{name}: Antwort nicht als JSON parsebar")
        else:
            errors.append(f"{name}: {res.get('error')}")
    raise LLMUnavailableError(
        "Kein lokaler CLI-Agent verfügbar (" + "; ".join(errors or ["claude/vibe/codex nicht installiert"]) + ")"
    )


# ── Dispatch ─────────────────────────────────────────────────────────────────


def _generate_json(prompt: str, schema_cls) -> dict:
    full = (
        prompt
        + "\n" + OMEGA3_RULES
        + "\n\nAntworte AUSSCHLIESSLICH mit einem JSON-Objekt, das exakt diesem JSON-Schema entspricht "
        "(keine Erklaerung, kein Markdown, kein Fließtext):\n"
        + json.dumps(schema_cls.model_json_schema(), ensure_ascii=False)
    )
    if llm_mode() == "cloud":
        return _generate_json_cloud(full, schema_cls)
    return _generate_json_local(full)


def extract_macros_from_text(text: str) -> MealEntry:
    """
    Takes a natural language description of a meal and returns structured
    macro and ingredient information (cloud: Vertex, local: CLI-Agent).
    Raises LLMUnavailableError if no backend is available; fabricated values are
    never returned as if they were a real nutrition estimate.
    """
    prompt = f"""
    You are an expert nutrition AI. The user has provided a description of what they ate.
    Your task is to estimate the macronutrients, breakdown the ingredients, and estimate
    the micronutrients (Vitamins/Minerals based on D-A-CH references).
    Provide realistic, average nutritional values. If amounts aren't specified, assume standard portion sizes.

    User Input:
    {text}
    """
    return MealEntry.model_validate(_generate_json(prompt, MealEntry))


def estimate_supplement_from_text(description: str) -> SupplementEstimate:
    """
    Takes a free-text description of a supplement and returns structured
    catalog data (name, unit, default dose, time of day).
    Raises LLMUnavailableError if no backend is available.
    """
    prompt = f"""
    Du bist Ernährungsexperte. Analysiere die folgende Supplement-Beschreibung
    und schätze Name, Einheit, übliche Einzeldosis und Einnahmezeitpunkt.

    Supplement:
    {description}
    """
    return SupplementEstimate.model_validate(_generate_json(prompt, SupplementEstimate))
