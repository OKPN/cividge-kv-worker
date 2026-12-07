import { parseObjectId } from "./object-id.js";

// Pure Link-metadata shapes for the delivery projection API (cividge-kv.js):
// ObjectRef construction for registration and KV metadata unpacking.
// The handlers keep the effects (KV / Durable Object calls); everything
// here is a pure function of its arguments. parseCanonicalLinkKey is NOT
// here: its canonical home is lifecycle-model.js.

export function isRealIpfsCid(c) {
  return typeof c === "string" && /^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,})$/.test(c);
}

export function objectRefForRegistration({ objectId, backend, cid, contentCid, s3Key, bucket }) {
  const object = parseObjectId(objectId);
  if (!object) throw new Error("Canonical ObjectId is required");
  const normalizedBackend = String(backend || "").toLowerCase();
  if (normalizedBackend === "r2") {
    const key = String(s3Key || "").trim();
    if (!key || !bucket) throw new Error("R2 Placement requires bucket and s3Key");
    const placements = [{ kind: "r2", executor: "worker", locator: { bucket, key } }];
    return { objectRef: object.objectRef, placements };
  }
  const ipfsCid = String(contentCid || cid || "").trim();
  if (!isRealIpfsCid(ipfsCid)) throw new Error("Filebase Placement requires a CID");
  if (normalizedBackend === "filebase_rpc") {
    return { objectRef: object.objectRef, placements: [{
      kind: "filebase_rpc", executor: "worker", provenance: "cividge_worker_rpc",
      locator: { cid: ipfsCid },
    }] };
  }
  if (normalizedBackend !== "filebase") throw new Error("Explicit Placement backend is required");
  const key = String(s3Key || "").trim();
  if (!key || !bucket) throw new Error("Filebase Placement requires bucket and s3Key");
  const placements = [{
    kind: "filebase",
    executor: "browser",
    locator: {
      bucket, key,
      cid: ipfsCid,
    },
  }];
  return { objectRef: object.objectRef, placements };
}

export function objectRefForExisting(value, metadata = {}) {
  return objectRefForRegistration({
    objectId: metadata.oid,
    backend: metadata.b || metadata.backend,
    cid: value,
    contentCid: metadata.c_cid || metadata.contentCid,
    s3Key: metadata.k_s3 || metadata.s3Key,
    bucket: metadata.bk || metadata.bucket,
  });
}

export function unpackMetadata(name, cid, meta = {}) {
  const flags = meta.f || 0;
  const isUnpinned = meta.unpinned !== undefined ? Boolean(meta.unpinned) : Boolean(flags & 1);
  const kuboStatus = meta.kuboStatus || (flags & 2 ? "pinned" : (flags & 4 ? "not_pinned" : null));
  const size = meta.s !== undefined ? meta.s : (meta.size || 0);
  const lastModified = meta.t !== undefined ? meta.t * 1000 : (meta.lastModified || Date.now());
  const expiresAt = meta.e !== undefined ? meta.e * 1000 : (meta.expiresAt || null);

  // hostname:filename の形式（別ドメイン用個別キー）かチェック
  const colonIdx = name.indexOf(":");
  let keyHost = null;
  let displayName = name;
  if (colonIdx > 0 && !name.startsWith("blob_")) {
    keyHost = name.substring(0, colonIdx);
    displayName = name.substring(colonIdx + 1);
  }

  const s3Key = meta.k_s3 || meta.s3Key || displayName;
  const width = Number(meta.w ?? meta.width) || null;
  const height = Number(meta.h ?? meta.height) || null;
  const lastKuboPinAttempt = meta.k !== undefined ? meta.k * 1000 : (meta.lastKuboPinAttempt || null);
  const civitaiTemporary = meta.ct !== undefined ? Boolean(meta.ct) : Boolean(meta.civitaiTemporary);

  const allowedHost = keyHost || meta.d || meta.allowedHost || null;

  const contentCid = meta.c_cid || meta.contentCid || null;
  const backend = meta.b || meta.backend || null;

  return {
    ...meta,
    rawKey: name,
    displayName,
    cid: cid || meta.cid || meta.c || "",
    size,
    s: size,
    lastModified,
    t: Math.floor(lastModified / 1000),
    unpinned: isUnpinned,
    kuboStatus,
    s3Key,
    bucket: meta.bk || meta.bucket || null,
    objectId: meta.oid || null,
    contentCid,
    backend,
    ...(meta.th ? { th: meta.th } : {}),
    ...(width && height ? { width, height, w: width, h: height } : {}),
    ...(allowedHost ? { allowedHost, d: allowedHost } : {}),
    ...(expiresAt ? { expiresAt, e: Math.floor(expiresAt / 1000) } : {}),
    ...(lastKuboPinAttempt ? { lastKuboPinAttempt } : {}),
    ...(civitaiTemporary ? { civitaiTemporary: true, ct: 1 } : {}),
  };
}

export function withCurrentPolicy(metadata, binding) {
  if (!binding?.policy) return metadata;
  const expiresAt = binding.policy.expiresAt;
  return { ...metadata, e: expiresAt ? Math.floor(expiresAt / 1000) : 0,
    expiresAt: expiresAt || null, cp: binding.policy.cachePolicy || "BOARD",
    cachePolicy: binding.policy.cachePolicy || "BOARD", policyRevision: binding.policy.revision };
}
