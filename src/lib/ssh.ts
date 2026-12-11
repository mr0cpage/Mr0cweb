import { createHash, createPublicKey, verify, type KeyObject } from "crypto";

function readSshString(buffer: Buffer, offset: number): { value: Buffer; next: number } {
  if (offset + 4 > buffer.length) throw new Error("Public key SSH không hợp lệ.");
  const length = buffer.readUInt32BE(offset);
  const start = offset + 4;
  const end = start + length;
  if (length > 8192 || end > buffer.length) throw new Error("Public key SSH không hợp lệ.");
  return { value: buffer.subarray(start, end), next: end };
}

export function parseEd25519PublicKey(value: string): { key: KeyObject; fingerprint: string } {
  const parts = value.trim().split(/\s+/);
  if (parts.length < 2 || parts[0] !== "ssh-ed25519") throw new Error("Chỉ hỗ trợ SSH public key dạng ssh-ed25519.");
  const blob = Buffer.from(parts[1], "base64");
  const algorithm = readSshString(blob, 0);
  const publicPart = readSshString(blob, algorithm.next);
  if (algorithm.value.toString("ascii") !== "ssh-ed25519" || publicPart.value.length !== 32 || publicPart.next !== blob.length) {
    throw new Error("SSH public key Ed25519 không hợp lệ.");
  }
  const derPrefix = Buffer.from("302a300506032b6570032100", "hex");
  const key = createPublicKey({ key: Buffer.concat([derPrefix, publicPart.value]), format: "der", type: "spki" });
  const fingerprint = "SHA256:" + createHash("sha256").update(blob).digest("base64").replace(/=+$/, "");
  return { key, fingerprint };
}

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
