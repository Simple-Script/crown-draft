#!/usr/bin/env bash
# Deploys the Crown Draft full game (built React client + authoritative
# Socket.IO server) to Google Cloud Run from this folder.
#
# Prerequisites: gcloud CLI installed and authenticated, a Google Cloud /
# Firebase project with billing enabled, and Cloud Run, Cloud Build, and
# Artifact Registry APIs enabled.
#
# Usage (single public URL, no Firebase Hosting needed):
#   PROJECT_ID=my-project bash scripts/deploy-cloud-run.sh
#
# Optional:
#   REGION=us-central1          Cloud Run region (default us-central1)
#   SERVICE=crown-draft         Cloud Run service name
#   CLIENT_ORIGIN=https://my-project.web.app,https://my-project.firebaseapp.com
#                               Comma-separated browser origins allowed to open
#                               Socket.IO. Set this when Firebase Hosting serves
#                               the frontend and the browser connects directly
#                               to this Cloud Run URL.
#   MIN_INSTANCES=0             0 = free-tier friendly cold starts; 1 = always warm
#   ENABLE_FIRESTORE_SYNC=false Optional Sanitized Firestore room mirror
#
# Rooms live in one server process's memory, so max-instances is pinned to 1.
set -euo pipefail

PROJECT_ID="${PROJECT_ID:?Set PROJECT_ID to your Google Cloud project id}"
REGION="${REGION:-us-central1}"
SERVICE="${SERVICE:-crown-draft}"
MIN_INSTANCES="${MIN_INSTANCES:-0}"
CLIENT_ORIGIN="${CLIENT_ORIGIN:-}"
ENABLE_FIRESTORE_SYNC="${ENABLE_FIRESTORE_SYNC:-false}"

# Use ^@^ as the delimiter so commas inside CLIENT_ORIGIN stay part of its value.
ENV_VARS="^@^NODE_ENV=production@FIREBASE_PROJECT_ID=${PROJECT_ID}@FIREBASE_ROOM_SYNC=${ENABLE_FIRESTORE_SYNC}"
if [[ -n "${CLIENT_ORIGIN}" ]]; then
  ENV_VARS="${ENV_VARS}@CLIENT_ORIGIN=${CLIENT_ORIGIN}"
fi

echo "Deploying ${SERVICE} from source to Cloud Run (${PROJECT_ID}/${REGION})..."
gcloud run deploy "${SERVICE}" \
  --source . \
  --project "${PROJECT_ID}" \
  --region "${REGION}" \
  --allow-unauthenticated \
  --port 8080 \
  --min-instances "${MIN_INSTANCES}" \
  --max-instances 1 \
  --concurrency 200 \
  --timeout 3600 \
  --set-env-vars "${ENV_VARS}"

echo "Service URL:"
gcloud run services describe "${SERVICE}" --project "${PROJECT_ID}" --region "${REGION}" --format='value(status.url)'
