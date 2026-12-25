#!/usr/bin/env bash
# Scan a preparation image for known vulnerabilities, with a pinned Grype.
#
#   tools/scan-image.sh <image> <commit the image was built from>
#
# Fails on a high or critical vulnerability in what Grype finds in the image,
# and on one with a fix listed in its ffmpeg. Those in the libraries built into
# ffmpeg are only listed: their fixes have to wait for a new static-ffmpeg.
# Grype recognises neither: their versions come from the static-ffmpeg
# image that commit's Dockerfile pins, and their NVD names (vendor:product)
# from tools/ffmpeg-cpes.json, where [] means NVD has no entry. False matches
# go in tools/ffmpeg-grype.yaml, with the reason.
set -euo pipefail
IMAGE="${1:?usage: tools/scan-image.sh <image> <commit>}"
COMMIT="${2:?usage: tools/scan-image.sh <image> <commit>}"
cd "$(git rev-parse --show-toplevel)"

WORK="$(mktemp -d)"
DB="$(docker volume create)"
trap 'rm -rf "$WORK"; docker volume rm "$DB" >/dev/null' EXIT

# anchore/grype v0.121.1, pinned by digest.
grype() {
  docker run --rm -v "$WORK:/w:ro" -v "$DB:/db" -e GRYPE_DB_CACHE_DIR=/db \
    anchore/grype@sha256:6b06708b036f74b2cd70e94b706b4586af96d1932e6ac46255940b2e39dd44a9 \
    "$@"
}

ffmpeg="$(docker create "$(git show "$COMMIT:Dockerfile" | sed -nE 's#^FROM (mwader/static-ffmpeg:[^ ]+) AS ffmpeg$#\1#p')" none)"
docker cp -q "$ffmpeg:/versions.json" "$WORK/versions.json"
docker rm "$ffmpeg" >/dev/null

# FreeType's entry is its libtool version, which NVD does not use:
# https://gitlab.freedesktop.org/freetype/freetype/-/blob/master/docs/VERSIONS.TXT
jq --slurpfile cpes tools/ffmpeg-cpes.json '
  {"26.6.20": "2.14.3"} as $freetype
  | if .ffmpeg then . else error("static-ffmpeg lists no ffmpeg version") end
  | (keys - ($cpes[0] | keys)) as $new
  | if $new == [] then . else error("add to tools/ffmpeg-cpes.json: \($new | join(", "))") end
  | .libfreetype |= ($freetype[.] // error("add the release of FreeType libtool version \(.) to tools/scan-image.sh"))
  | {bomFormat: "CycloneDX", specVersion: "1.6", version: 1, components: [
      to_entries[]
      | .key as $name
      | (.value | sub("-r[0-9]+$"; "")) as $version
      | $cpes[0][$name][]
      | {type: "library", name: $name, version: $version, cpe: "cpe:2.3:a:\(.):\($version):*:*:*:*:*:*:*"}
    ]}' "$WORK/versions.json" >"$WORK/all.cdx.json"
jq '.components |= map(select(.name == "ffmpeg"))' "$WORK/all.cdx.json" >"$WORK/ffmpeg.cdx.json"
jq '.components |= map(select(.name != "ffmpeg"))' "$WORK/all.cdx.json" >"$WORK/libraries.cdx.json"
cp tools/ffmpeg-grype.yaml "$WORK/"
docker save "$IMAGE" -o "$WORK/image.tar"

failed=0
echo "== $IMAGE"
grype docker-archive:/w/image.tar --fail-on high || failed=1
echo "== ffmpeg (suppressed: no fix listed)"
grype sbom:/w/ffmpeg.cdx.json --only-fixed --show-suppressed --fail-on high || failed=1
echo "== the libraries built into ffmpeg: listed only (suppressed: a false match)"
grype sbom:/w/libraries.cdx.json -c /w/ffmpeg-grype.yaml --show-suppressed || failed=1
exit "$failed"
