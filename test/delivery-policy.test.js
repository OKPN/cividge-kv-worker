import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateR2Offload } from "../delivery-policy.js";

const ORIGIN = "https://r2-cdn.example";
const base = {
  hasPassword: false,
  expiresTimestamp: null,
  ext: "mp4",
  r2Key: "objects/bafyexample",
  resolveOrigin: () => ORIGIN,
};

test("offload allowed only when every condition holds", () => {
  assert.equal(evaluateR2Offload(base), ORIGIN);
  assert.equal(evaluateR2Offload({ ...base, ext: "flac" }), ORIGIN);
  assert.equal(evaluateR2Offload({ ...base, hasPassword: true }), null);
  assert.equal(evaluateR2Offload({ ...base, expiresTimestamp: 1893456000 }), null);
  assert.equal(evaluateR2Offload({ ...base, ext: "png" }), null);
  assert.equal(evaluateR2Offload({ ...base, r2Key: "uploads/bafyexample" }), null);
  assert.equal(evaluateR2Offload({ ...base, resolveOrigin: () => null }), null);
});

test("resolveOrigin is not called when a local condition already fails", () => {
  let calls = 0;
  const counting = () => { calls += 1; return ORIGIN; };
  assert.equal(evaluateR2Offload({ ...base, hasPassword: true, resolveOrigin: counting }), null);
  assert.equal(evaluateR2Offload({ ...base, ext: "txt", resolveOrigin: counting }), null);
  assert.equal(calls, 0);
  assert.equal(evaluateR2Offload({ ...base, resolveOrigin: counting }), ORIGIN);
  assert.equal(calls, 1);
});
