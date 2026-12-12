#!/usr/bin/env bash
# Prepares the Hula build of the Evolution gateway in OUTDIR, ready for docker build.
# Usage: hula/deploy/evolution/build.sh OUTDIR
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="${1:?usage: build.sh OUTDIR}"
tag="2.3.8"
commit="182c255ae351ff31043d7d6b872799b809338c42"
baileys="7.0.0-rc14"
jimp="^1.6.1"

git clone --quiet --depth 1 --branch "$tag" https://github.com/EvolutionAPI/evolution-api.git "$out"
actual="$(git -C "$out" rev-parse HEAD)"
if [ "$actual" != "$commit" ]; then
  echo "tag $tag moved: expected $commit, got $actual" >&2
  exit 1
fi

cp "$here/overlay/src/utils/resolveLidRemoteJidAlt.ts" "$out/src/utils/resolveLidRemoteJidAlt.ts"
rm "$out/patches/baileys+7.0.0-rc.9.patch"
cp "$here/overlay/patches/baileys+$baileys.patch" "$out/patches/"
git -C "$out" apply "$here/service.patch"

cd "$out"
npm pkg set "dependencies.baileys=$baileys" "dependencies.jimp=$jimp"
npm install --package-lock-only --ignore-scripts --no-audit --no-fund --silent
echo "prepared Evolution $tag with baileys $baileys in $out"
