/// <reference lib="es2026.typedarrays" />

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
  }
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  if (typeof Buffer !== "undefined") {
    const buf = Buffer.from(value, "base64");
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) as Uint8Array<ArrayBuffer>;
  }
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes as Uint8Array<ArrayBuffer>;
}

if (typeof (Uint8Array as any).fromBase64 !== "function") {
  (Uint8Array as any).fromBase64 = function (value: string): Uint8Array {
    return base64ToBytes(value);
  };
}
if (typeof (Uint8Array.prototype as any).toBase64 !== "function") {
  (Uint8Array.prototype as any).toBase64 = function (): string {
    return bytesToBase64(this);
  };
}
