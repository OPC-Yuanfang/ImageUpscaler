#!/usr/bin/env bash
# Manual code deployment for an already configured Worker.
# CI uses the same build and skip-build deployment commands. Resource creation,
# database migrations, runtime secrets, and CMS updates are separate operations.
set -euo pipefail

cd "$(dirname "$0")/.."

YES=0
PREVIEW=0
for arg in "$@"; do
  case "$arg" in
    --yes) YES=1 ;;
    --preview) PREVIEW=1 ;;
    *) echo "Unknown flag: $arg (supported: --yes --preview)"; exit 1 ;;
  esac
done

node scripts/cf-config.mjs validate
echo "Manual Worker deployment from branch: $(git branch --show-current)"
echo "Production configuration: wrangler.jsonc"
echo "This publishes code only. Apply reviewed database migrations separately."

if [ "$YES" -ne 1 ]; then
  if [ -t 0 ]; then
    read -r -p "Build and deploy now? [y/N] " REPLY
    case "$REPLY" in
      y|Y|yes|Yes) ;;
      *) echo "Aborted."; exit 2 ;;
    esac
  else
    echo "Configuration checked. Rerun with --yes after authorizing deployment."
    exit 2
  fi
fi

pnpm ci:check
pnpm cf:build
if [ "$PREVIEW" -eq 1 ]; then
  pnpm exec vinext deploy --skip-build --preview
else
  pnpm exec vinext deploy --skip-build
fi
