// Canonical media classification for the worker.
// Upload acceptance (upload.js) and delivery (delivery.js) must agree on
// which extensions exist and which of them are stream media: an extension
// accepted at upload but unclassifiable at delivery (or the reverse) was
// the 2026-11-12 review P1. Keep every list here and nowhere else.
//
// Archive formats (zip/7z/rar/tar/gz) and executables stay blocked per
// the README design (origin defense). The 2026-11-12 review also removed
// the silent rename of unknown extensions to .webp.

export const IMAGE_EXTS = ["jpg", "jpeg", "png", "webp", "gif", "avif", "jxl", "bmp", "ico"];
export const VIDEO_EXTS = ["mp4", "webm", "mov", "m4v", "avi", "ogv"];
export const AUDIO_EXTS = ["mp3", "wav", "ogg", "m4a", "flac", "aac"];
export const STREAM_MEDIA_EXTS = [...VIDEO_EXTS, ...AUDIO_EXTS];
export const DOCUMENT_EXTS = ["pdf", "txt", "md", "json", "csv"];
export const ALLOWED_EXTS = [...IMAGE_EXTS, ...VIDEO_EXTS, ...AUDIO_EXTS, ...DOCUMENT_EXTS];

// Matches exactly the ALLOWED_EXTS set (jpg/jpeg via jpe?g).
export const DELIVERY_EXT_RE = /\.(webp|png|jpe?g|gif|jxl|avif|bmp|ico|mp4|webm|mov|m4v|avi|ogv|mp3|wav|ogg|m4a|flac|aac|pdf|txt|md|json|csv)$/i;

export const MIME_TYPES = {
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  jxl: "image/jxl",
  avif: "image/avif",
  bmp: "image/bmp",
  ico: "image/x-icon",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  m4v: "video/mp4",
  avi: "video/x-msvideo",
  ogv: "video/ogg",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  flac: "audio/flac",
  aac: "audio/aac",
  pdf: "application/pdf",
  txt: "text/plain; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  json: "application/json; charset=utf-8",
  csv: "text/csv; charset=utf-8",
};

export function isVideoExt(ext) {
  return VIDEO_EXTS.includes(String(ext || "").toLowerCase());
}

export function isAudioExt(ext) {
  return AUDIO_EXTS.includes(String(ext || "").toLowerCase());
}

export function isStreamMediaExt(ext) {
  return STREAM_MEDIA_EXTS.includes(String(ext || "").toLowerCase());
}
