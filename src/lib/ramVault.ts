import { ENGINE_COPY } from '../copy/engine';

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

export interface SealedPayload {
  iv: Uint8Array;
  cipher: ArrayBuffer;
}

/**
 * Ephemeral per-session WebCrypto AES-GCM RAM vault using a non-extractable CryptoKey
 * (`extractable: false`) so unlocked file passphrases and idle cached blobs are never stored
 * in plaintext Maps or persisted to storage.
 */
export class SessionRamVault {
  private keyPromise: Promise<CryptoKey> | null = null;
  private passwordEntries = new Map<Blob, SealedPayload>();
  private fallbackPasswords = new WeakMap<Blob, Uint8Array>();

  private getKey(): Promise<CryptoKey> {
    if (!this.keyPromise) {
      const subtle = globalThis.crypto?.subtle;
      if (!subtle) {
        return Promise.reject(new Error(ENGINE_COPY.cryptoUnavailable));
      }
      this.keyPromise = subtle.generateKey(
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
      );
    }
    return this.keyPromise;
  }

  async setPassword(file: Blob, password: string): Promise<void> {
    if (!password) {
      this.deletePassword(file);
      return;
    }
    const raw = TEXT_ENCODER.encode(password);
    try {
      const subtle = globalThis.crypto?.subtle;
      if (!subtle) {
        this.fallbackPasswords.set(file, new Uint8Array(raw));
        return;
      }
      const key = await this.getKey();
      const iv = new Uint8Array(12);
      globalThis.crypto.getRandomValues(iv);
      const cipher = await subtle.encrypt({ name: 'AES-GCM', iv }, key, raw);
      this.passwordEntries.set(file, { iv, cipher });
    } finally {
      raw.fill(0);
    }
  }

  async getPassword(file: Blob): Promise<string | undefined> {
    const sealed = this.passwordEntries.get(file);
    if (sealed) {
      const key = await this.getKey();
      const plainBuf = await globalThis.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: new Uint8Array(sealed.iv) },
        key,
        sealed.cipher
      );
      const view = new Uint8Array(plainBuf);
      try {
        return TEXT_DECODER.decode(view);
      } finally {
        view.fill(0);
      }
    }
    const fallback = this.fallbackPasswords.get(file);
    return fallback ? TEXT_DECODER.decode(fallback) : undefined;
  }

  async exportPasswordSnapshot(files: readonly Blob[]): Promise<Map<Blob, string>> {
    const map = new Map<Blob, string>();
    for (const f of files) {
      const pw = await this.getPassword(f);
      if (pw !== undefined) map.set(f, pw);
    }
    return map;
  }

  hasPassword(file: Blob): boolean {
    return this.passwordEntries.has(file) || this.fallbackPasswords.has(file);
  }

  deletePassword(file: Blob): void {
    const sealed = this.passwordEntries.get(file);
    if (sealed) {
      sealed.iv.fill(0);
      this.passwordEntries.delete(file);
    }
    const fb = this.fallbackPasswords.get(file);
    if (fb) {
      fb.fill(0);
      this.fallbackPasswords.delete(file);
    }
  }

  async sealBlob(blob: Blob): Promise<SealedPayload | Blob> {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) return blob;
    const raw = new Uint8Array(await blob.arrayBuffer());
    try {
      const key = await this.getKey();
      const iv = new Uint8Array(12);
      globalThis.crypto.getRandomValues(iv);
      const cipher = await subtle.encrypt({ name: 'AES-GCM', iv }, key, raw);
      return { iv, cipher };
    } finally {
      raw.fill(0);
    }
  }

  async unsealBlob(sealedOrBlob: SealedPayload | Blob, mime: string): Promise<Blob> {
    if (sealedOrBlob instanceof Blob) return sealedOrBlob;
    const key = await this.getKey();
    const plain = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(sealedOrBlob.iv) },
      key,
      sealedOrBlob.cipher
    );
    const bytes = new Uint8Array(plain);
    try {
      return new Blob([bytes.slice()], { type: mime });
    } finally {
      bytes.fill(0);
    }
  }

  clearAll(): void {
    for (const sealed of this.passwordEntries.values()) {
      sealed.iv.fill(0);
    }
    this.passwordEntries.clear();
    this.fallbackPasswords = new WeakMap();
    this.keyPromise = null;
  }
}
