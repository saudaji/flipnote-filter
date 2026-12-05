#!/bin/sh
set -eu
ffmpeg -hide_banner -loglevel error -nostdin -n \
  -f lavfi -i 'testsrc2=size=1920x1080:rate=30:duration=10' \
  -f lavfi -i 'aevalsrc=if(lt(mod(t+0.5\,1)\,0.075)\,0.8*sin(2*PI*1000*t)\,0):s=48000:d=10' \
  -vf "drawbox=x=40:y=40:w=240:h=160:color=black:t=fill,drawbox=x=40:y=40:w=240:h=160:color=white:t=fill:enable='eq(mod(n,30),15)'" \
  -c:v libx264 -preset fast -crf 20 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:a aac -b:a 192k -movflags +faststart "${1:?Indica la ruta de salida del clip}"
