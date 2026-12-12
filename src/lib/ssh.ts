import { createHash, createPublicKey, verify } from "crypto";

const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
const SSH_SIG_MAGIC = Buffer.from("SSHSIG", "ascii");

function readSshString(buffer: Buffer, offset: { value: number }): Buffer {
  if (offset.value + 4 > buffer.length) throw new Error("SSH signature is truncated");
  const length = buffer.readUInt32BE(offset.value);
  offset.value += 4;
  if (length > 1_000_000 || offset.value + length > buffer.length) throw new Error("SSH signature field is invalid");
  const value = buffer.subarray(offset.value, offset.value + length);
  offset.value += length;
  return value;
}

function encodeSshString(value: Buffer): Buffer {
  const size = Buffer.alloc(4);
  size.writeUInt32BE(value.length, 0);
  return Buffer.concat([size, value]);
}

export function parseEd25519PublicKey(value: string): { normalized: string; blob: Buffer; fingerprint: string } | null {
  const parts = value.trim().split(/\\s+/);
  if (parts.length < 2 || parts[0] !== "ssh-ed25519") return null;
  let blob: Buffer;
  try { blob = Buffer.from(parts[1], "base64"); } catch { return null; }
  try {
    const offset = { value: 0 };
    const type = readSshString(blob, offset).toString("ascii");
    const raw = readSshString(blob, offset);
    if (type !== "ssh-ed25519" || raw.length !== 32 || offset.value !== blob.length) return null;
  } catch { return null; }
  const fingerprint = "SHA256:" + createHash("sha256").update(blob).digest("base64").replace(/=+$/, "");
  return { normalized: "ssh-ed25519 " + parts[1] + (parts.length > 2 ? " " + parts.slice(2).join(" ") : ""), blob, fingerprint };
}

function decodeSignatureFile(encoded: string): Buffer {
  const outer = Buffer.from(encoded, "base64");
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
    if (!expected) return false;
    const data = decodeSignatureFile(signatureBase64);
    if (data.subarray(0, 6).compare(SSH_SIG_MAGIC) !== 0) return false;
    const offset = { value: 6 };
    const version = data.readUInt32BE(offset.value);
    offset.value += 4;
    if (version !== 1) return false;

    const publicBlob = readSshString(data, offset);
    const namespace = readSshString(data, offset);
    const reserved = readSshString(data, offset);
    const hashAlgorithm = readSshString(data, offset);
    const signatureBlob = readSshString(data, offset);
    if (offset.value !== data.length || !publicBlob.equals(expected.blob)) return false;
    if (namespace.toString("utf8") !== "mroc-manager" || reserved.length !== 0) return false;
    const hashName = hashAlgorithm.toString("ascii");
    if (hashName !== "sha512" && hashName !== "sha256") return false;

    const signatureOffset = { value: 0 };
    const signatureType = readSshString(signatureBlob, signatureOffset).toString("ascii");
    const signature = readSshString(signatureBlob, signatureOffset);
    if (signatureOffset.value !== signatureBlob.length || signatureType !== "ssh-ed25519" || signature.length !== 64) return false;

    const publicOffset = { value: 0 };
    readSshString(publicBlob, publicOffset);
    const rawPublicKey = readSshString(publicBlob, publicOffset);
    if (rawPublicKey.length !== 32 || publicOffset.value !== publicBlob.length) return false;
    const keyObject = createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, rawPublicKey]),
      format: "der",
      type: "spki",
    });
    const digest = createHash(hashName).update(message, "utf8").digest();
    const signedPayload = Buffer.concat([
      SSH_SIG_MAGIC,
      encodeSshString(namespace),
      encodeSshString(reserved),
      encodeSshString(hashAlgorithm),
      encodeSshString(digest),
    ]);
    return verify(null, signedPayload, keyObject, signature);
  } catch {
    return false;
  }
}
