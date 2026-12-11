#!/usr/bin/env bash
# 把 raw/ 的圖轉成 sprite: 白底圖用四角 floodfill 去外部白底 (透明底圖略過), 內部白色乘上羊皮紙色, trim, 縮到 256px.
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
  # 左上角已經透明代表 raw 圖本身有 alpha, 不需要 floodfill 去白底.
  # 透明底圖的背景會殘留極低的 alpha, 會擋住 trim, 所以把 8% 以下的 alpha 歸零.
  cutout=(-channel A -level 8%,100% +channel)
  if [ "$(magick "$raw" -alpha set -format '%[fx:p{0,0}.a<0.5]' info:)" != 1 ]; then
    cutout=(-fuzz 12% -fill none
      -draw "color 0,0 floodfill" -draw "color %[fx:w-1],0 floodfill"
      -draw "color 0,%[fx:h-1] floodfill" -draw "color %[fx:w-1],%[fx:h-1] floodfill")
  fi
  magick "$raw" -alpha set "${cutout[@]}" \
    -channel R -evaluate multiply 0.953 -channel G -evaluate multiply 0.902 -channel B -evaluate multiply 0.784 +channel \
    -trim +repage -resize '256x256>' -strip "$out"
  echo "processed $name"
done
