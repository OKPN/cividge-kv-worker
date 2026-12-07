import { isStreamMediaExt } from "./media-types.js";

// Pure delivery decisions, separated from the fetch effects in delivery.js
// (the same policy/effects split the frontend uses for FIFO: fifo-policy.js
// decides, capacity-execution.js acts).

// R2 offload: unauthenticated, non-expiring stream media stored under
// objects/ may be 307-redirected to the matching R2 custom domain so Range
// seeks bypass Worker/KV quotas. Every condition is required. The caller
// still confirms physical presence with R2 head() before redirecting, and
// resolveOrigin runs only after the cheap local conditions pass (the
// original short-circuit order is preserved).
export function evaluateR2Offload({ hasPassword, expiresTimestamp, ext, r2Key, resolveOrigin }) {
  if (hasPassword) return null;
  if (expiresTimestamp) return null;
  if (!isStreamMediaExt(ext)) return null;
  if (!String(r2Key || "").startsWith("objects/")) return null;
  return resolveOrigin() || null;
}
