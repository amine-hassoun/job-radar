#!/usr/bin/env bash
# Run in Google Cloud Shell:  ./gcp/deploy.sh
set -euo pipefail
cd "$(dirname "$0")"
PROJECT="$(gcloud config get-value project 2>/dev/null)"
if [ -z "$PROJECT" ]; then
  gcloud projects list
  read -r -p "Type the PROJECT_ID to use: " PROJECT
  gcloud config set project "$PROJECT"
fi

echo "==> Turning on the Google Cloud services"
gcloud services enable cloudfunctions.googleapis.com run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com firestore.googleapis.com \
  secretmanager.googleapis.com storage.googleapis.com iam.googleapis.com

exists() { gcloud secrets describe "$1" >/dev/null 2>&1; }
save() { printf %s "$2" | gcloud secrets create "$1" --data-file=-; }
exists job-radar-key || save job-radar-key "$(openssl rand -hex 32)"

echo "==> Building (about 5 minutes)"
printf 'project_id = "%s"\n' "$PROJECT" > terraform.tfvars
terraform init -input=false
terraform apply

echo
echo "==> Done. In the extension, open the settings (gear), and under My cloud paste:"
echo "URL: $(terraform output -raw ingest_url)"
echo "Key: $(gcloud secrets versions access latest --secret=job-radar-key)"
echo "The key is private: do not share it."
