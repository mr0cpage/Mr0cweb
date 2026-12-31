function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
function readString(data: Uint8Array, offset: number): { value: Uint8Array; next: number } {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (offset + 4 > data.length) throw new Error("Tệp SSH private key không hợp lệ.");
  const length = view.getUint32(offset, false);
  const start = offset + 4;
  const end = start + length;
  if (end > data.length || length > 16384) throw new Error("Tệp SSH private key không hợp lệ.");
  return { value: data.slice(start, end), next: end };
}
function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { output.set(part, offset); offset += part.length; }
  return output;
}
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}
function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Parses an unencrypted OpenSSH Ed25519 private key locally; the key never leaves this browser. */
export async function signOpenSshEd25519(challenge: string, privateKeyText: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error("Trình duyệt này không hỗ trợ WebCrypto.");
  const match = privateKeyText.trim().match(/-----BEGIN OPENSSH PRIVATE KEY-----([\s\S]+?)-----END OPENSSH PRIVATE KEY-----/);
  if (!match) throw new Error("Hãy chọn private key OpenSSH Ed25519 (không mã hóa bằng mật khẩu).");
  const encoded = match[1].replace(/\s+/g, "");
  const bytes = decodeBase64(encoded);
  const magic = new TextEncoder().encode("openssh-key-v1\0");
  if (magic.some((byte, index) => bytes[index] !== byte)) throw new Error("Định dạng OpenSSH private key không hợp lệ.");
  let offset = magic.length;
  const cipher = readString(bytes, offset); offset = cipher.next;
  const kdf = readString(bytes, offset); offset = kdf.next;
  const options = readString(bytes, offset); offset = options.next;
  if (new TextDecoder().decode(cipher.value) !== "none" || new TextDecoder().decode(kdf.value) !== "none" || options.value.length !== 0) {
    throw new Error("Private key đang được mã hóa bằng passphrase. Hãy tạo key Ed25519 không passphrase riêng cho đăng nhập web.");
  }
  if (offset + 4 > bytes.length || new DataView(bytes.buffer).getUint32(offset, false) !== 1) throw new Error("Chỉ hỗ trợ một SSH key Ed25519 trong tệp.");
  offset += 4;
  const publicBlob = readString(bytes, offset); offset = publicBlob.next;
  const privateBlock = readString(bytes, offset);
  let inner = 0;
  const view = new DataView(privateBlock.value.buffer, privateBlock.value.byteOffset, privateBlock.value.byteLength);
  const check1 = view.getUint32(inner, false); inner += 4;
  const check2 = view.getUint32(inner, false); inner += 4;
  if (check1 !== check2) throw new Error("Private key không hợp lệ.");
  const keyType = readString(privateBlock.value, inner); inner = keyType.next;
  if (new TextDecoder().decode(keyType.value) !== "ssh-ed25519") throw new Error("Chỉ hỗ trợ SSH Ed25519.");
  const publicPart = readString(privateBlock.value, inner); inner = publicPart.next;
  const privatePart = readString(privateBlock.value, inner);
  if (publicPart.value.length !== 32 || privatePart.value.length !== 64) throw new Error("Dữ liệu Ed25519 không hợp lệ.");
  const seed = privatePart.value.slice(0, 32);
  const pkcs8Prefix = Uint8Array.from([0x30,0x2e,0x02,0x01,0x00,0x30,0x05,0x06,0x03,0x2b,0x65,0x70,0x04,0x22,0x04,0x20]);
  const signingKey = await crypto.subtle.importKey("pkcs8", toArrayBuffer(concatBytes(pkcs8Prefix, seed)), { name: "Ed25519" }, false, ["sign"]);
  const signature = await crypto.subtle.sign({ name: "Ed25519" }, signingKey, toArrayBuffer(new TextEncoder().encode(challenge)));
  return toBase64(new Uint8Array(signature));
}
