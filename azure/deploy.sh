#!/usr/bin/env bash
# Run in Azure Cloud Shell (Bash):  ./azure/deploy.sh
set -euo pipefail
cd "$(dirname "$0")"
export ARM_SUBSCRIPTION_ID="$(az account show --query id -o tsv)"

echo "==> Creating the resources"
terraform init -input=false
terraform apply
APP="$(terraform output -raw app_name)"

setting() { az functionapp config appsettings list -g job-radar -n "$APP" --query "[?name=='$1'].value" -o tsv; }
KEY="$(setting JOB_RADAR_KEY)"
[ -n "$KEY" ] || KEY="$(openssl rand -hex 32)"
az functionapp config appsettings set -g job-radar -n "$APP" -o none \
  --settings "JOB_RADAR_KEY=$KEY"

echo "==> Uploading the code"
BUILD="$(mktemp -d)"
cp function/* "$BUILD/"
cp ../gcp/function/main.py "$BUILD/core.py"
(cd "$BUILD" && zip -q app.zip ./*)
az functionapp deployment source config-zip -g job-radar -n "$APP" --src "$BUILD/app.zip" --build-remote true -o none

cat > ../extension/config.js <<CONFIG
const JOB_RADAR_CONFIG = {
  endpoint: "$(terraform output -raw ingest_url)",
  key: "$KEY",
};
CONFIG
(cd .. && zip -qr "$HOME/job-radar-extension.zip" extension)
echo "==> Done. Download ~/job-radar-extension.zip (it holds your private key: do not share it)."
command -v download >/dev/null && download "$HOME/job-radar-extension.zip" || true
