# Cloud Run image for the Coach backend (server.py, FastAPI/uvicorn).
# Build context = repo root:  gcloud run deploy coach-api --source . --project fitness-aos
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app/backend:/app:/app/backend/fitness/anatomy-kb \
    COACH_HOST=0.0.0.0 \
    COACH_PORT=8080 \
    COACH_FITNESS_BACKEND_ROOT=/app/backend \
    COACH_ALIAS_PORT=0 \
    FITNESS_SYNC_OWNER=0

WORKDIR /app

COPY requirements-server.txt ./
# Server-Runtime + Projekt-Deps (aus pyproject.toml dependencies; Paket selbst wird nicht gebaut,
# PYTHONPATH zeigt auf /app — Modul-Import ohne pip install .)
RUN pip install --no-cache-dir -r requirements-server.txt \
    && pip install --no-cache-dir PyYAML "fastapi>=0.115" "uvicorn[standard]>=0.54" httpx rich loguru watchdog wasabi typer tqdm halo typing-extensions firebase-admin rapidfuzz textual sqlalchemy alembic

# Vollst. Repo (server.py liest u. a. coach-backends.json zur Startzeit);
# .dockerignore haelt node_modules/dist/.git etc. aus dem Context
COPY . .

# firebase-admin uses Application Default Credentials on Cloud Run (no key file).
# Secrets from ~/.config/coach/backend.env go in via --set-secrets (see deploy/cloud-run/deploy.sh).
EXPOSE 8080
CMD ["python3", "server.py"]
