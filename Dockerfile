# Cloud Run image for the Coach backend (server.py, FastAPI/uvicorn).
# Build context = repo root:  gcloud run deploy coach-api --source . --project fitness-aos
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app/modules/backend:/app/src/api:/app:/app/modules/backend/fitness/anatomy-kb \
    COACH_HOST=0.0.0.0 \
    COACH_PORT=8080 \
    COACH_FITNESS_BACKEND_ROOT=/app/modules/backend \
    COACH_ALIAS_PORT=0 \
    COACH_FUEL_API_ENABLED=0 \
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

# modules/backend ist ein Gitlink auf Vital-OS/backend (öffentlich) und kommt im Build-Kontext nur als Link/leer an:
# den im Index gepinnten Stand (BACKEND_REF) laden. Pin ändern: `git ls-tree HEAD modules/backend`.
ARG BACKEND_REF=64f76b7d789f12c89f5baed75769398f6d0d4a85
RUN rm -rf /app/modules/backend && mkdir -p /app/modules/backend \
    && python3 -c "import sys,urllib.request; urllib.request.urlretrieve('https://codeload.github.com/Vital-OS/backend/tar.gz/'+sys.argv[1], '/tmp/backend.tgz')" "$BACKEND_REF" \
    && tar -xzf /tmp/backend.tgz -C /app/modules/backend --strip-components=1 \
    && rm /tmp/backend.tgz \
    && test -d /app/modules/backend/fitness

# firebase-admin uses Application Default Credentials on Cloud Run (no key file).
# Secrets from ~/.config/coach/backend.env go in via --set-secrets (see deploy/cloud-run/deploy.sh).
EXPOSE 8080
CMD ["python3", "src/api/server.py"]
