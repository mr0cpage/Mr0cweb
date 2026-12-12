import { createHash, createPublicKey, verify, type KeyObject } from "crypto";

const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
const SSH_SIG_MAGIC = Buffer.from("SSHSIG", "ascii");

function readSshString(buffer: Buffer, offset: number): { value: Buffer; next: number } {
  if (offset + 4 > buffer.length) throw new Error("SSH data is truncated.");
  const length = buffer.readUInt32BE(offset);
  const start = offset + 4;
  const end = start + length;
  if (length > 1_000_000 || end > buffer.length) throw new Error("SSH data is invalid.");
  return { value: buffer.subarray(start, end), next: end };
}

function encodeSshString(value: Buffer): Buffer {
  const size = Buffer.alloc(4);
  size.writeUInt32BE(value.length, 0);
  return Buffer.concat([size, value]);
}

export function parseEd25519PublicKey(value: string): {
  key: KeyObject;
  fingerprint: string;
  normalized: string;
  blob: Buffer;
} {
  const parts = value.trim().split(/\\s+/);
  if (parts.length < 2 || parts[0] !== "ssh-ed25519") throw new Error("Chỉ hỗ trợ SSH public key dạng ssh-ed25519.");
  const blob = Buffer.from(parts[1], "base64");
  const algorithm = readSshString(blob, 0);
  const publicPart = readSshString(blob, algorithm.next);
  if (algorithm.value.toString("ascii") !== "ssh-ed25519" || publicPart.value.length !== 32 || publicPart.next !== blob.length) {
    throw new Error("SSH public key Ed25519 không hợp lệ.");
  }
  const key = createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, publicPart.value]), format: "der", type: "spki" });
  const fingerprint = "SHA256:" + createHash("sha256").update(blob).digest("base64").replace(/=+$/, "");
  const normalized = "ssh-ed25519 " + parts[1] + (parts.length > 2 ? " " + parts.slice(2).join(" ") : "");
  return { key, fingerprint, normalized, blob };
}

function decodeOpenSshSignature(signatureBase64: string): Buffer {
  const outer = Buffer.from(signatureBase64, "base64");
  const text = outer.toString("utf8");
  if (text.startsWith("-----BEGIN SSH SIGNATURE-----")) {
    const body = text
      .replace(/^-----BEGIN SSH SIGNATURE-----\\s*/, "")
      .replace(/\\s*-----END SSH SIGNATURE-----\\s*$/, "")
      .replace(/\\s+/g, "");
    return Buffer.from(body, "base64");
  }
  return outer;
}

export function verifyOpenSshSignature(signatureBase64: string, message: string, expectedPublicKey: string): boolean {
  try {
    const expected = parseEd25519PublicKey(expectedPublicKey);
    const data = decodeOpenSshSignature(signatureBase64);
    if (data.subarray(0, 6).compare(SSH_SIG_MAGIC) !== 0) return false;
    let offset = 6;
    const version = data.readUInt32BE(offset);
    offset += 4;
    if (version !== 1) return false;

    const publicBlob = readSshString(data, offset);
    offset = publicBlob.next;
    const namespace = readSshString(data, offset);
    offset = namespace.next;
    const reserved = readSshString(data, offset);
    offset = reserved.next;
    const hashAlgorithm = readSshString(data, offset);
    offset = hashAlgorithm.next;
    const signatureBlob = readSshString(data, offset);
    offset = signatureBlob.next;
    if (offset !== data.length || !publicBlob.value.equals(expected.blob)) return false;
    if (namespace.value.toString("utf8") !== "mroc-manager" || reserved.value.length !== 0) return false;

    const hashName = hashAlgorithm.value.toString("ascii");
    if (hashName !== "sha512" && hashName !== "sha256") return false;
    const signatureType = readSshString(signatureBlob.value, 0);
    const signature = readSshString(signatureBlob.value, signatureType.next);
    if (signatureType.value.toString("ascii") !== "ssh-ed25519" || signature.value.length !== 64 || signature.next !== signatureBlob.value.length) return false;

    const digest = createHash(hashName).update(message, "utf8").digest();
    const signedPayload = Buffer.concat([
      SSH_SIG_MAGIC,
      encodeSshString(namespace.value),
      encodeSshString(reserved.value),
      encodeSshString(hashAlgorithm.value),
      encodeSshString(digest),
    ]);
    return verify(null, signedPayload, expected.key, signature.value);
  } catch {
    return false;
  }
}

// Retained for callers that use a raw Ed25519 signature instead of OpenSSH SIG format.
export function verifySshSignature(publicKey: string, challenge: string, signatureBase64: string): boolean {
  try {
    const { key } = parseEd25519PublicKey(publicKey);
    const signature = Buffer.from(signatureBase64, "base64");
    if (signature.length !== 64) return false;
    return verify(null, Buffer.from(challenge, "utf8"), key, signature);
  } catch {
    return false;
  }
}
