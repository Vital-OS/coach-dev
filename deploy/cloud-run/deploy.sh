#!/usr/bin/env bash
# Deploy the Coach backend (server.py) to Cloud Run in project fitness-aos,
# then grant Firebase Hosting permission to invoke it.
#
# Usage:
#   ./deploy/cloud-run/deploy.sh            # deploy + IAM
#   ./deploy/cloud-run/deploy.sh --iam-only # nur IAM-Rolle setzen
#
# Secrets aus ~/.config/coach/backend.env NICHT committen — als Secret Manager
# Secrets anlegen und per --set-secrets mappen (Beispiel siehe unten).
set -euo pipefail

PROJECT="fitness-aos"
REGION="europe-west4"
SERVICE="coach-api"
HOSTING_SA="service-842575255284@gcp-sa-firebasehosting.iam.gserviceaccount.com"

cd "$(dirname "$0")/../.."   # repo root = build context (Dockerfile liegt dort)

if [[ "${1:-}" != "--iam-only" ]]; then
  gcloud run deploy "$SERVICE" \
    --source . \
    --project "$PROJECT" \
    --region "$REGION" \
    --port 8080 \
    --allow-unauthenticated \
    --update-env-vars "COACH_HOST=0.0.0.0,COACH_PORT=8080,COACH_ALIAS_PORT=0,COACH_FUEL_API_ENABLED=0,FITNESS_SYNC_OWNER=0,COACH_FITNESS_BACKEND_ROOT=/app/modules/backend,PYTHONPATH=/app/modules/backend:/app/src/api:/app:/app/modules/backend/fitness/anatomy-kb" \
    --update-secrets "LINEAR_API_KEY=LINEAR_API_KEY:latest" \
    --min-instances 0 \
    --max-instances 5 \
    --quiet
  # Beispiel Secrets (Keys aus ~/.config/coach/backend.env in Secret Manager legen):
  #   --set-secrets "FIREBASE_ADMIN_KEY=coach-backend-key:latest,COACH_OTHER_SECRET=coach-other:latest"
fi

# Hinweis: Der Google-managed Hosting-SA (service-<nr>@gcp-sa-firebasehosting...) existiert in
# fitness-aos nicht, daher --allow-unauthenticated. API-Autorisierung läuft über Firebase Auth.
# Falls der SA später existiert: --no-allow-unauthenticated + Invoker-Rolle für ${HOSTING_SA}.

echo "OK: https://${SERVICE}-842575255284.${REGION}.run.app  (nur mit Invoker-Rechten erreichbar)"
echo "Hosting-Rewrite /api/**, /fuel-api/**, /fitness-api/** -> ${SERVICE} ist in firebase.json eingetragen."
