// NOIR core: PIN, invite code, E2EE (X25519 + HKDF-SHA256 + AES-256-GCM).
// Mashhoor library hi use hoti hai (@noble/*) — apna crypto invent nahi kiya.
import { x25519 } from '@noble/curves/ed25519';
import { gcm } from '@noble/ciphers/aes';
import { sha256 } from '@noble/hashes/sha256';
import { hkdf } from '@noble/hashes/hkdf';
import { randomBytes, bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils';

export const MAX_MEMBERS = 10;
const enc = new TextEncoder();
const dec = new TextDecoder();

export function bytesToB64(bytes) {
  let s = '';
  bytes.forEach((b) => { s += String.fromCharCode(b); });
  return globalThis.btoa ? globalThis.btoa(s) : Buffer.from(bytes).toString('base64');
}
export function b64ToBytes(b64) {
  if (globalThis.atob) {
    const s = globalThis.atob(b64);
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

// ---- PIN (sirf hash rakha jata hai, PIN kabhi nahi) ----
export function makePinRecord(pin) {
  const salt = randomBytes(16);
  const hash = sha256(new Uint8Array([...salt, ...utf8ToBytes('noir-pin:' + pin)]));
  return { salt: bytesToHex(salt), hash: bytesToHex(hash) };
}
export function checkPin(pin, record) {
  if (!record) return false;
  const hash = sha256(new Uint8Array([...hexToBytes(record.salt), ...utf8ToBytes('noir-pin:' + pin)]));
  return bytesToHex(hash) === record.hash;
}

// ---- Invite code ----
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function makeInviteCode() {
  const r = randomBytes(8);
  const part = (a) => a.map((b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
  return `NOIR-${part([...r.slice(0, 4)])}-${part([...r.slice(4, 8)])}`;
}
export function isInviteCodeFormat(code) {
  return /^NOIR-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(String(code || '').trim().toUpperCase());
}
export function hashInviteCode(code) {
  return bytesToHex(sha256(utf8ToBytes('noir-invite:' + String(code).trim().toUpperCase())));
}
// Server par bhi yahi seema hai (SQL trigger); ye local jaanch ke liye hai.
export function canJoin(memberCount) {
  return memberCount < MAX_MEMBERS;
}

// ---- E2EE identity + message ----
export function makeIdentity() {
  const privateKey = x25519.utils.randomPrivateKey();
  const publicKey = x25519.getPublicKey(privateKey);
  return { privateKey: bytesToB64(privateKey), publicKey: bytesToB64(publicKey) };
}
function messageKey(myPrivateB64, theirPublicB64) {
  const shared = x25519.getSharedSecret(b64ToBytes(myPrivateB64), b64ToBytes(theirPublicB64));
  return hkdf(sha256, shared, undefined, utf8ToBytes('noir-message-v1'), 32);
}
export function encryptFor(myPrivateB64, theirPublicB64, plaintext) {
  const nonce = randomBytes(12);
  const cipher = gcm(messageKey(myPrivateB64, theirPublicB64), nonce);
  const ct = cipher.encrypt(enc.encode(plaintext));
  return { nonce: bytesToB64(nonce), ciphertext: bytesToB64(ct) };
}
export function decryptFrom(myPrivateB64, theirPublicB64, box) {
  const cipher = gcm(messageKey(myPrivateB64, theirPublicB64), b64ToBytes(box.nonce));
  return dec.decode(cipher.decrypt(b64ToBytes(box.ciphertext)));
}
