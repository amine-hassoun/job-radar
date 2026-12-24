#!/usr/bin/env bash
# Run in AWS CloudShell:  ./scripts/cloudshell.sh   (installs Terraform, then runs quickstart.sh)
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=1.17.0
BIN=/tmp/job-radar-bin
# providers are too big for CloudShell's 1 GB home folder; the Terraform state still stays in infra/
export TF_DATA_DIR=/tmp/job-radar-terraform

if [ ! -x "$BIN/terraform" ]; then
  echo "==> Installing Terraform $VERSION"
  ARCH="$(uname -m | sed 's/x86_64/amd64/;s/aarch64/arm64/')"
  ZIP="terraform_${VERSION}_linux_${ARCH}.zip"
  URL="https://releases.hashicorp.com/terraform/$VERSION"
  (
    cd "$(mktemp -d)"
    curl -sSfLO "$URL/$ZIP"
    curl -sSfLO "$URL/terraform_${VERSION}_SHA256SUMS"
    grep " $ZIP\$" "terraform_${VERSION}_SHA256SUMS" | sha256sum -c --quiet  # refuse a damaged download
    unzip -qo "$ZIP" terraform -d "$BIN"
  )
fi
export PATH="$BIN:$PATH"

EMAIL="${1:-}"
[ -n "$EMAIL" ] || read -r -p "Your email address (for error alerts): " EMAIL
QS_PASTE=1 ./scripts/quickstart.sh "$EMAIL"
