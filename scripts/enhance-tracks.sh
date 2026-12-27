#!/bin/bash
# Rebuild the committed lesson tracks from the original Language Transfer audio.
#
#   1. originals: 128 kbps stereo MP3s from the URLs in src/data/tracks.json
#      (kept outside git, e.g. /workspace/lt-originals/orig-NN.mp3)
#   2. DeepFilterNet3 speech enhancement (noise reduction), attenuation limited
#      to 12 dB so the voice is not processed too hard
#   3. gentle voice EQ (high-pass 75 Hz, -1.5 dB at 250 Hz, +2.5 dB at 3.2 kHz,
#      -1.5 dB at 7.5 kHz) and two stages of compression to lift quiet speech
#   4. +12 dB gain into a limiter at -2 dB, so integrated loudness lands near
#      -14 LUFS and peaks stay below about -1 dBFS (no clipping)
#   5. encode mono MP3 at 192 kbps, same filename public/audio/track-NN.mp3
#
# Duration and timing are preserved (the limiter's 2 ms lookahead is trimmed),
# so transcript word timings stay aligned.
#
# Usage: ORIG_DIR=/path/to/originals scripts/enhance-tracks.sh [NN ...]
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
ORIG_DIR=${ORIG_DIR:-/workspace/lt-originals}
DF=${DEEPFILTER:-deepFilter}
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
list=("$@")
if [ ${#list[@]} -eq 0 ]; then list=($(seq -w 1 90)); fi
PRE="highpass=f=75,equalizer=f=250:t=q:w=1.0:g=-1.5,equalizer=f=3200:t=q:w=1.2:g=2.5,equalizer=f=7500:t=q:w=1.5:g=-1.5,acompressor=threshold=-26dB:ratio=3:attack=5:release=150:makeup=3,acompressor=threshold=-18dB:ratio=2.5:attack=3:release=120:makeup=1"
for i in "${list[@]}"; do
  n=$(printf %02d $((10#$i)))
  ffmpeg -y -v error -i "$ORIG_DIR/orig-$n.mp3" -ac 1 -ar 48000 "$WORK/track-$n.wav"
  "$DF" -m DeepFilterNet3 --atten-lim 12 -o "$WORK" "$WORK/track-$n.wav" >/dev/null 2>&1
  ffmpeg -y -v error -i "$WORK/track-${n}_DeepFilterNet3.wav" -af "$PRE" -c:a pcm_f32le "$WORK/pre.wav"
  ffmpeg -y -v error -i "$WORK/pre.wav" -af "volume=12dB,alimiter=limit=0.79:attack=2:release=60:level=disabled:asc=1,atrim=start_sample=96,apad=pad_len=96,aresample=44100" -c:a libmp3lame -b:a 192k -ac 1 "$ROOT/public/audio/track-$n.mp3"
  rm -f "$WORK"/*.wav
  echo "track-$n.mp3 enhanced"
done
