/**
 * pdf.js 6 uses a few very new JavaScript built-ins that Node 24 does not ship yet.
 * Browsers the app targets have them; this keeps the headless red-team pipeline faithful.
 */
const bytesPrototype = Uint8Array.prototype as Uint8Array & { toHex?: () => string };
if (!bytesPrototype.toHex) {
  bytesPrototype.toHex = function toHex(this: Uint8Array): string {
    return Array.from(this, (byte) => byte.toString(16).padStart(2, '0')).join('');
  };
}

type Insertable = {
  has(key: unknown): boolean;
  get(key: unknown): unknown;
  set(key: unknown, value: unknown): unknown;
  getOrInsert?: (key: unknown, value: unknown) => unknown;
  getOrInsertComputed?: (key: unknown, compute: (key: unknown) => unknown) => unknown;
};

for (const Collection of [Map, WeakMap] as unknown as Array<{ prototype: Insertable }>) {
  Collection.prototype.getOrInsert ??= function getOrInsert(this: Insertable, key, value) {
    if (!this.has(key)) this.set(key, value);
    return this.get(key);
  };
  Collection.prototype.getOrInsertComputed ??= function getOrInsertComputed(this: Insertable, key, compute) {
    if (!this.has(key)) this.set(key, compute(key));
    return this.get(key);
  };
}
