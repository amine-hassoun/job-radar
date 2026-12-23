#!/usr/bin/env bash
# Run in Google Cloud Shell:  ./gcp/deploy.sh you@gmail.com
set -euo pipefail
cd "$(dirname "$0")"
EMAIL="${1:?Usage: ./gcp/deploy.sh you@gmail.com}"
PROJECT="$(gcloud config get-value project 2>/dev/null)"
[ -n "$PROJECT" ] || { echo "Choose a project first: gcloud config set project YOUR_PROJECT_ID"; exit 1; }

echo "==> Turning on the Google Cloud services"
gcloud services enable cloudfunctions.googleapis.com run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com firestore.googleapis.com cloudscheduler.googleapis.com \
  secretmanager.googleapis.com storage.googleapis.com iam.googleapis.com

exists() { gcloud secrets describe "$1" >/dev/null 2>&1; }
save() { printf %s "$2" | gcloud secrets create "$1" --data-file=-; }
exists job-radar-key || save job-radar-key "$(openssl rand -hex 32)"
if ! exists job-radar-smtp; then
  read -rsp "Paste your Gmail app password (hidden), then Enter: " PASS; echo
  save job-radar-smtp "${PASS// /}"
fi

echo "==> Building (about 5 minutes)"
printf 'project_id = "%s"\nemail      = "%s"\n' "$PROJECT" "$EMAIL" > terraform.tfvars
terraform init -input=false
terraform apply

cat > ../extension/config.js <<CONFIG
const JOB_RADAR_CONFIG = {
  endpoint: "$(terraform output -raw ingest_url)",
  key: "$(gcloud secrets versions access latest --secret=job-radar-key)",
};
CONFIG
(cd .. && zip -qr "$HOME/job-radar-extension.zip" extension)
echo "==> Done. Download ~/job-radar-extension.zip (it holds your private key: do not share it)."
command -v cloudshell >/dev/null && cloudshell download "$HOME/job-radar-extension.zip" || true
