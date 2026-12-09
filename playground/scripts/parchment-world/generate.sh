#!/usr/bin/env bash
# 用 agy 產生 ParchmentWorld 素材.用法: generate.sh [name ...] (不給 name 則產生全部缺少的素材)
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$(cd "$HERE/../../res/ParchmentWorld" && pwd -W 2>/dev/null || pwd)"
STYLE="hand-drawn antique fantasy map illustration, sepia brown ink line art with fine cross-hatching, engraved parchment map style, one isolated subject centered with generous margin, on a pure flat white background, no text, no letters, no border, no frame, no background scenery"

gen_one() {
  local name="$1" desc="$2" file="$OUT/raw/$1.png"
  [ -f "$file" ] && return 0
  for attempt in 1 2; do
    agy -p "Generate an image and save it as a PNG file at $file . Image: $desc. Style: $STYLE. Reply only with the saved file path." --print-timeout 400s >/dev/null 2>&1
    [ -f "$file" ] && { echo "ok $name"; return 0; }
  done
  echo "FAIL $name"
}
export -f gen_one
export OUT STYLE

gen_parchment() {
  local file="$OUT/raw/parchment.png"
  [ -f "$file" ] && return 0
  agy -p "Generate an image and save it as a PNG file at $file . Image: a flat seamless antique parchment paper texture filling the entire frame, warm light beige and tan, subtle mottled stains, faint fibers, evenly lit, no drawings, no text, no border, no edges, no vignette. Reply only with the saved file path." --print-timeout 400s >/dev/null 2>&1
  [ -f "$file" ] && echo "ok parchment" || echo "FAIL parchment"
}
export -f gen_parchment

if [ $# -gt 0 ]; then
  for n in "$@"; do grep "^$n|" "$HERE/prompts.txt"; done
else
  cat "$HERE/prompts.txt"
fi | tr -d '\r' | xargs -P 6 -d '\n' -I{} bash -c 'line="$1"; gen_one "${line%%|*}" "${line#*|}"' _ {}
[ $# -eq 0 ] && gen_parchment
