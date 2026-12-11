#!/usr/bin/env bash
# 用 agy 的 image-generator 產生 ParchmentWorld 素材.用法: generate.sh [name ...] (不給 name 則產生全部缺少的素材)
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$(cd "$HERE/../../res/ParchmentWorld" && pwd -W 2>/dev/null || pwd)"
STYLE="hand-drawn antique fantasy map illustration, sepia brown ink line art with fine cross-hatching, engraved parchment map style, one isolated subject centered with generous margin, on a fully transparent background (PNG with alpha channel, every pixel outside the subject fully transparent), the inside of the subject filled with opaque off-white paper color, no white backdrop, no checkerboard pattern, no drop shadow, no text, no letters, no border, no frame, no background scenery"
PARCHMENT="a flat seamless antique parchment paper texture filling the entire frame, warm light beige and tan, subtle mottled stains, faint fibers, evenly lit, no drawings, no text, no border, no edges, no vignette"
# quota 用完時建立這個檔案,其餘的工作看到它就不再呼叫 agy.
STOP="$(mktemp -u)"

# gen_image <name> <image prompt>: 已存在則略過;失敗時印出 agy 的最後一行訊息.
gen_image() {
  local name="$1" prompt="$2" file="$OUT/raw/$1.png" log=""
  [ -f "$file" ] && return 0
  for attempt in 1 2; do
    [ -f "$STOP" ] && return 0
    log="$(agy -p "Use the image-generator to generate an image and save it as a PNG file at $file . Image: $prompt. Reply only with the saved file path." --print-timeout 400s 2>&1)"
    [ -f "$file" ] && { echo "ok $name"; return 0; }
    if grep -qiE 'ResourceExhausted|quota' <<<"$log"; then
      touch "$STOP"
      echo "QUOTA $name: $(grep -iE 'ResourceExhausted|quota' <<<"$log" | tail -n 1)"
      return 0
    fi
  done
  echo "FAIL $name: $(tail -n 1 <<<"$log")"
}
export -f gen_image
export OUT STYLE STOP

if [ $# -gt 0 ]; then
  for n in "$@"; do grep "^$n|" "$HERE/prompts.txt"; done
else
  cat "$HERE/prompts.txt"
fi | tr -d '\r' | xargs -P 6 -d '\n' -I{} bash -c 'line="$1"; gen_image "${line%%|*}" "${line#*|}. Style: $STYLE"' _ {}
[ $# -eq 0 ] && gen_image parchment "$PARCHMENT"
quota=0
[ -f "$STOP" ] && quota=1
rm -f "$STOP"
exit "$quota"
