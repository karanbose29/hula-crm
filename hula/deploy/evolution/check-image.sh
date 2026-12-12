#!/usr/bin/env bash
# Fails unless IMAGE carries the Hula changes: patched baileys and the history resolver.
# Usage: hula/deploy/evolution/check-image.sh IMAGE
set -euo pipefail
image="${1:?usage: check-image.sh IMAGE}"
docker run --rm --entrypoint sh "$image" -c '
  set -e
  grep -q "\"version\": \"7.0.0-rc14\"" node_modules/baileys/package.json
  grep -q "CB:status" node_modules/baileys/lib/Socket/messages-recv.js
  grep -q "dropping spoofed self-only protocolMessage" -r node_modules/baileys/lib
  grep -q "History LID to PN lookup failed" dist/main.js
'
echo "image $image carries baileys 7.0.0-rc14, the status patch and the history resolver"
