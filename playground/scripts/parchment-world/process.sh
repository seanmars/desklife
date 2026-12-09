#!/usr/bin/env bash
# 把 raw/ 的白底圖轉成去背 sprite: 四角 floodfill 去外部白底, 內部白色乘上羊皮紙色, trim, 縮到 256px.
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
RES="$HERE/../../res/ParchmentWorld"
for raw in "$RES"/raw/*.png; do
  name="$(basename "$raw" .png)"
  out="$RES/$name.png"
  [ "$out" -nt "$raw" ] && continue
  if [ "$name" = parchment ]; then
    magick "$raw" -resize 1024x1024 "$out"
    continue
  fi
  magick "$raw" -alpha set -fuzz 12% -fill none \
    -draw "color 0,0 floodfill" -draw "color %[fx:w-1],0 floodfill" \
    -draw "color 0,%[fx:h-1] floodfill" -draw "color %[fx:w-1],%[fx:h-1] floodfill" \
    -channel R -evaluate multiply 0.953 -channel G -evaluate multiply 0.902 -channel B -evaluate multiply 0.784 +channel \
    -trim +repage -resize '256x256>' -strip "$out"
  echo "processed $name"
done
