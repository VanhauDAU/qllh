#!/usr/bin/env bash
# Tối ưu âm thanh Pinky từ thư mục nguồn (tên tệp dạng "[cảm xúc] Lời thoại.mp3")
# thành public/mascot/sounds/v1/<id>.mp3.
#
#   bash frontend/scripts/build-mascot-sounds.sh "/đường/dẫn/sound mascot"
#
# Mỗi tệp: cắt khoảng lặng đầu/cuối, chuẩn hóa độ to 2 lượt (-18 LUFS, đỉnh -1.5 dBTP)
# để mọi câu nghe đều nhau, fade 10/40 ms tránh tiếng "bụp", mono 44.1 kHz,
# MP3 CBR 56 kbps (decodeAudioData hỗ trợ trên mọi trình duyệt), bỏ metadata.
# Đổi nội dung tệp thì tăng thư mục phiên bản (v2…) vì tệp được cache immutable.
set -euo pipefail

SRC=${1:?Thiếu thư mục nguồn}
OUT="$(cd "$(dirname "$0")/.." && pwd)/public/mascot/sounds/v1"
mkdir -p "$OUT"

# id;tên tệp nguồn — id phải khớp MASCOT_CLIPS trong src/features/mascot/sound/cues.ts
MAP=(
  "hello;[warmly] Xin chào!.mp3"
  "hello-glad;[cheerful] Xin chào! Rất vui được gặp bạn!.mp3"
  "can-i-help;[curious] Mình có thể giúp gì cho bạn nhỉ?.mp3"
  "you-called;[playfully] Hihi! Bạn gọi mình hả?.mp3"
  "ticklish;[giggles] Nhột quá đi mất!.mp3"
  "goodbye;[warmly] Tạm biệt nhé! Hẹn gặp lại bạn!.mp3"
  "hmm;[curious] Hmm....mp3"
  "huh;[confused] Hửm?.mp3"
  "oh;[curious] Oh?.mp3"
  "aha;[excited] A ha!.mp3"
  "woohoo;[excited] Woohoo!.mp3"
  "yeah;[excited] Yeahhh!.mp3"
  "wow;[surprised] Wow!.mp3"
  "hihi;[giggles] Hihi!.mp3"
  "hehe;[mischievously] Hehe!.mp3"
  "hahaha;[laughs] Hahaha!.mp3"
  "mwah;[playfully] Mwah!.mp3"
  "mhm;[happily] Mhm!.mp3"
  "yay;[happily] Yay!.mp3"
  "phew;[relieved] Phew!.mp3"
  "aww;[sad] Aww....mp3"
  "oops;[sheepishly] Oops!.mp3"
)

TRIM="silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.02,areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.04,areverse"

for entry in "${MAP[@]}"; do
  id=${entry%%;*}
  file="$SRC/${entry#*;}"
  [[ -f "$file" ]] || { echo "Không thấy: $file" >&2; exit 1; }

  # Cắt lặng trước; câu ngắn hơn 400 ms (cửa sổ đo EBU R128) được đệm lặng khi đo
  # rồi cắt lại đúng độ dài, để loudnorm không trả về -inf.
  cut="$OUT/.$id.cut.wav"
  tmp="$OUT/.$id.wav"
  ffmpeg -hide_banner -loglevel error -y -i "$file" -af "$TRIM" -ac 1 -ar 44100 "$cut"
  dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$cut")
  PAD="apad=whole_dur=1"

  # Lượt 1: đo độ to.
  stats=$(ffmpeg -hide_banner -nostats -i "$cut" \
    -af "$PAD,loudnorm=I=-18:TP=-1.5:LRA=11:print_format=json" -f null - 2>&1 |
    sed -n '/^{/,/^}/p')
  get() { printf '%s' "$stats" | sed -n "s/.*\"$1\" : \"\([^\"]*\)\".*/\1/p"; }

  # Lượt 2: chuẩn hóa tuyến tính theo số đo, cắt về độ dài thật.
  ffmpeg -hide_banner -loglevel error -y -i "$cut" \
    -af "$PAD,loudnorm=I=-18:TP=-1.5:LRA=11:measured_I=$(get input_i):measured_TP=$(get input_tp):measured_LRA=$(get input_lra):measured_thresh=$(get input_thresh):offset=$(get target_offset):linear=true,aresample=44100,atrim=end=$dur" \
    -ac 1 "$tmp"
  fade_start=$(awk -v d="$dur" 'BEGIN { s = d - 0.04; if (s < 0) s = 0; print s }')
  ffmpeg -hide_banner -loglevel error -y -i "$tmp" \
    -af "afade=t=in:d=0.01,afade=t=out:st=$fade_start:d=0.04" \
    -map_metadata -1 -id3v2_version 0 -write_xing 1 \
    -codec:a libmp3lame -b:a 56k -ac 1 -ar 44100 "$OUT/$id.mp3"
  rm -f "$cut"
  rm -f "$tmp"
  printf '%-12s %6s B  %ss\n' "$id" "$(wc -c <"$OUT/$id.mp3" | tr -d ' ')" "$dur"
done
