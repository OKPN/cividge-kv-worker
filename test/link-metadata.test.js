import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isRealIpfsCid,
  objectRefForExisting,
  objectRefForRegistration,
  unpackMetadata,
  withCurrentPolicy,
} from "../link-metadata.js";

const OID = `sha256:${"0".repeat(64)}`;
const CID_V0 = `Qm${"1".repeat(44)}`;
const CID_V1 = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";

test("isRealIpfsCid accepts v0 and v1 CIDs and rejects other strings", () => {
  assert.equal(isRealIpfsCid(CID_V0), true);
  assert.equal(isRealIpfsCid(CID_V1), true);
  assert.equal(isRealIpfsCid("not-a-cid"), false);
  assert.equal(isRealIpfsCid(""), false);
  assert.equal(isRealIpfsCid(null), false);
});

test("objectRefForRegistration builds placements per backend and fails closed", () => {
  assert.deepEqual(
    objectRefForRegistration({ objectId: OID, backend: "r2", s3Key: "objects/x", bucket: "b1" }),
    { objectRef: OID, placements: [{ kind: "r2", executor: "worker", locator: { bucket: "b1", key: "objects/x" } }] },
  );
  assert.throws(() => objectRefForRegistration({ objectId: OID, backend: "r2", s3Key: "objects/x" }), /bucket and s3Key/);
  assert.throws(() => objectRefForRegistration({ objectId: OID, backend: "filebase", cid: "nope", s3Key: "k", bucket: "b" }), /requires a CID/);
  const rpc = objectRefForRegistration({ objectId: OID, backend: "filebase_rpc", cid: CID_V1 });
  assert.equal(rpc.placements[0].provenance, "cividge_worker_rpc");
  const fb = objectRefForRegistration({ objectId: OID, backend: "filebase", cid: CID_V0, s3Key: "k", bucket: "b" });
  assert.equal(fb.placements[0].executor, "browser");
  assert.throws(() => objectRefForRegistration({ objectId: OID, backend: "kubo", cid: CID_V1 }), /backend is required/);
  assert.throws(() => objectRefForRegistration({ backend: "r2", s3Key: "k", bucket: "b" }), /ObjectId is required/);
});

test("objectRefForExisting reads the short metadata keys", () => {
  const ref = objectRefForExisting(CID_V0, { oid: OID, b: "filebase", k_s3: "key1", bk: "bucket1" });
  assert.equal(ref.objectRef, OID);
  assert.equal(ref.placements[0].locator.key, "key1");
  assert.equal(ref.placements[0].locator.bucket, "bucket1");
});

test("unpackMetadata decodes flags, timestamps and the host:filename key form", () => {
  const plain = unpackMetadata("file.webp", "cid", {});
  assert.equal(plain.displayName, "file.webp");
  assert.equal(plain.s3Key, "file.webp");
  assert.equal(plain.unpinned, false);

  const flagged = unpackMetadata("Example.com:file.webp", "cid", { f: 3, t: 1700000000, e: 1800000000, s: 42 });
  assert.equal(flagged.displayName, "file.webp");
  assert.equal(flagged.allowedHost, "Example.com");
  assert.equal(flagged.unpinned, true);
  assert.equal(flagged.kuboStatus, "pinned");
  assert.equal(flagged.lastModified, 1700000000000);
  assert.equal(flagged.expiresAt, 1800000000000);
  assert.equal(flagged.size, 42);

  assert.equal(unpackMetadata("f", "c", { f: 4 }).kuboStatus, "not_pinned");
  const blob = unpackMetadata("blob_abc:file.webp", "cid", {});
  assert.equal(blob.displayName, "blob_abc:file.webp");
});

test("withCurrentPolicy overlays the binding policy only when present", () => {
  const meta = { cid: "x" };
  assert.equal(withCurrentPolicy(meta, null), meta);
  const overlaid = withCurrentPolicy(meta, { policy: { expiresAt: 1800000000000, cachePolicy: "MEDIA", revision: 7 } });
  assert.equal(overlaid.e, 1800000000);
  assert.equal(overlaid.expiresAt, 1800000000000);
  assert.equal(overlaid.cp, "MEDIA");
  assert.equal(overlaid.policyRevision, 7);
});
