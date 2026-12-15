#!/usr/bin/env bash
# Whether a release needs a new preparation image. The image is built only
# from the Dockerfile, .dockerignore and the files .dockerignore lets in; a
# release that changes none of them since the newest image in the registry
# (a reader-only release, for example) has that same image already.
#
#   tools/image-changed.sh <commit>
#
# Prints "publish" (something changed, or no earlier image exists) or
# "skip <version>" (the image <version> is built from the same files).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
REF="${1:?usage: tools/image-changed.sh <commit>}"
IMAGE=ghcr.io/roumail/shelfvideo

# What the image is built from at a commit.
inputs() {
  printf '%s\n' Dockerfile .dockerignore
  git show "$1:.dockerignore" 2>/dev/null | sed -n 's/^!//p'
}

SHA="$(git rev-parse "$REF^{commit}")"
# Release tags before this commit, newest first.
while IFS= read -r tag; do
  [[ "$(git rev-parse "$tag^{commit}")" == "$SHA" ]] && continue
  docker manifest inspect "$IMAGE:${tag#v}" >/dev/null 2>&1 || continue
  # The newest earlier release with an image: compare what both are built from.
  files=()
  while IFS= read -r f; do files+=("$f"); done < <({ inputs "$tag"; inputs "$SHA"; } | sort -u)
  if git diff --quiet "$tag" "$SHA" -- "${files[@]}"; then
    echo "skip ${tag#v}"
  else
    echo publish
  fi
  exit 0
done < <(git tag --merged "$SHA" --sort=-v:refname 'v[0-9]*.[0-9]*.[0-9]*')
echo publish
