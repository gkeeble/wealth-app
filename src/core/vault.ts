/** The offline copy. Everything is encrypted with a key made from the passphrase, which is never stored. */
const SLOT = 'wealth.vault'
const ROUNDS = 600_000

interface Stored { v: 1; salt: string; iv: string; data: string }
export interface Key { key: CryptoKey; salt: Uint8Array<ArrayBuffer> }
export class WrongPassphrase extends Error {}

const b64 = (bytes: Uint8Array) => {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function derive(passphrase: string, salt: Uint8Array<ArrayBuffer>): Promise<Key> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
  return { key, salt }
}

export const vaultExists = () => localStorage.getItem(SLOT) != null
export const eraseVault = () => localStorage.removeItem(SLOT)
export const newKey = (passphrase: string) => derive(passphrase, crypto.getRandomValues(new Uint8Array(16)))

export async function saveVault(k: Key, content: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k.key, new TextEncoder().encode(JSON.stringify(content)))
  const stored: Stored = { v: 1, salt: b64(k.salt), iv: b64(iv), data: b64(new Uint8Array(data)) }
  localStorage.setItem(SLOT, JSON.stringify(stored))
}

export async function openVault<T>(passphrase: string): Promise<{ key: Key; content: T }> {
  const stored: Stored = JSON.parse(localStorage.getItem(SLOT)!)
  const key = await derive(passphrase, unb64(stored.salt))
  let plain: ArrayBuffer
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(stored.iv) }, key.key, unb64(stored.data))
  } catch {
    throw new WrongPassphrase()
  }
  return { key, content: JSON.parse(new TextDecoder().decode(plain)) }
}
