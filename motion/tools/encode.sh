#!/usr/bin/env bash
# encode.sh <frames dir> <audio.wav> <out basename>
# makes <out>-4k.mp4 (3840x2160 60fps) and <out>-1080p.mp4
set -e
F=$1; A=$2; O=$3
CS="-colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv"
ffmpeg -v error -stats -y -framerate 60 -i "$F/f_%05d.jpg" -i "$A" \
  -vf "scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p" \
  -c:v libx264 -preset medium -crf 19 -tune film -profile:v high -level 5.2 -g 120 $CS \
  -c:a aac -b:a 320k -ar 48000 -shortest -movflags +faststart "$O-4k.mp4"
ffmpeg -v error -stats -y -i "$O-4k.mp4" \
  -vf "scale=1920:1080:flags=lanczos" -c:v libx264 -preset slow -crf 19 -tune film -profile:v high -level 4.2 -g 120 $CS \
  -c:a copy -movflags +faststart "$O-1080p.mp4"
ls -la "$O-4k.mp4" "$O-1080p.mp4"
