import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ALLOWED_EXTS,
  AUDIO_EXTS,
  DELIVERY_EXT_RE,
  DOCUMENT_EXTS,
  IMAGE_EXTS,
  STREAM_MEDIA_EXTS,
  VIDEO_EXTS,
  isAudioExt,
  isStreamMediaExt,
  isVideoExt,
  MIME_TYPES,
} from "../media-types.js";

test("ALLOWED_EXTS is exactly the union of the four groups, without duplicates", () => {
  const union = [...IMAGE_EXTS, ...VIDEO_EXTS, ...AUDIO_EXTS, ...DOCUMENT_EXTS];
  assert.deepEqual([...ALLOWED_EXTS].sort(), [...union].sort());
  assert.equal(new Set(ALLOWED_EXTS).size, ALLOWED_EXTS.length);
});

test("STREAM_MEDIA_EXTS is exactly video + audio", () => {
  assert.deepEqual([...STREAM_MEDIA_EXTS].sort(), [...VIDEO_EXTS, ...AUDIO_EXTS].sort());
});

test("DELIVERY_EXT_RE matches every allowed extension", () => {
  for (const ext of ALLOWED_EXTS) {
    assert.match(`file.${ext}`, DELIVERY_EXT_RE, ext);
    assert.match(`file.${ext.toUpperCase()}`, DELIVERY_EXT_RE, ext);
  }
});

test("DELIVERY_EXT_RE rejects archives, executables and active content", () => {
  for (const ext of ["zip", "7z", "rar", "tar", "gz", "exe", "html", "svg", "js", "php"]) {
    assert.doesNotMatch(`file.${ext}`, DELIVERY_EXT_RE, ext);
  }
});

test("predicates are case-insensitive and tolerate empty input", () => {
  assert.equal(isVideoExt("MP4"), true);
  assert.equal(isVideoExt("png"), false);
  assert.equal(isAudioExt("Flac"), true);
  assert.equal(isStreamMediaExt("m4a"), true);
  assert.equal(isStreamMediaExt("webp"), false);
  assert.equal(isVideoExt(""), false);
  assert.equal(isVideoExt(undefined), false);
});

test("MIME_TYPES covers exactly the allowed extensions", () => {
  assert.deepEqual(Object.keys(MIME_TYPES).sort(), [...ALLOWED_EXTS].sort());
  assert.equal(MIME_TYPES.mp4, "video/mp4");
  assert.equal(MIME_TYPES.m4v, "video/mp4");
  assert.equal(MIME_TYPES.flac, "audio/flac");
  assert.equal(MIME_TYPES.txt, "text/plain; charset=utf-8");
});
