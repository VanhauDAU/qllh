/**
 * Định dạng ghi âm (Q05). Kho chỉ nhận MP3/M4A/WAV/OGG ở nhóm âm thanh, nên ưu
 * tiên MP4 (Safari, Chrome mới) rồi OGG (Firefox); trình duyệt chỉ có WebM thì
 * gửi như tệp WebM (nhóm video, vẫn phát được bằng `FilePreview`).
 */
export type RecordingFormat = {
  /** Đưa vào `new MediaRecorder(stream, { mimeType })`. */
  recorderMime: string;
  /** `type` của `File` gửi đi — phải khớp đuôi, không kèm codec. */
  fileMime: string;
  extension: "m4a" | "ogg" | "webm";
};

const FORMATS: readonly RecordingFormat[] = [
  { recorderMime: "audio/mp4", fileMime: "audio/mp4", extension: "m4a" },
  {
    recorderMime: "audio/ogg;codecs=opus",
    fileMime: "audio/ogg",
    extension: "ogg",
  },
  {
    recorderMime: "audio/webm;codecs=opus",
    fileMime: "video/webm",
    extension: "webm",
  },
  { recorderMime: "audio/webm", fileMime: "video/webm", extension: "webm" },
];

/** null = trình duyệt không ghi âm được: ẩn nút, vẫn cho tải tệp có sẵn. */
export function pickRecordingFormat(
  isSupported: ((mime: string) => boolean) | null = typeof MediaRecorder ===
  "undefined"
    ? null
    : (mime) => MediaRecorder.isTypeSupported(mime),
): RecordingFormat | null {
  if (!isSupported) return null;
  return FORMATS.find((format) => isSupported(format.recorderMime)) ?? null;
}

export function recordingFile(
  chunks: Blob[],
  format: RecordingFormat,
  baseName: string,
) {
  return new File(chunks, `${baseName}.${format.extension}`, {
    type: format.fileMime,
  });
}
