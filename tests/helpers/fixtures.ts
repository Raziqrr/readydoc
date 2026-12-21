import { PDFDocument, StandardFonts } from 'pdf-lib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function uint32BE(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = new TextEncoder().encode(type);
  const crcInput = new Uint8Array(4 + data.length);
  crcInput.set(typeBytes, 0);
  crcInput.set(data, 4);
  const out = new Uint8Array(12 + data.length);
  out.set(uint32BE(data.length), 0);
  out.set(typeBytes, 4);
  out.set(data, 8);
  out.set(uint32BE(crc32(crcInput)), 8 + data.length);
  return out;
}

/**
 * 1x1 transparent PNG bytes with valid IHDR, optional metadata chunks (`tEXt`, `eXIf`), IDAT, and IEND.
 */
export function buildSyntheticPng(options?: {
  textChunks?: Array<[string, string]>;
  withExifChunk?: boolean;
}): Uint8Array {
  const basePng = Uint8Array.from(
    atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='),
    (c) => c.charCodeAt(0)
  );
  if (!options?.textChunks?.length && !options?.withExifChunk) {
    return basePng;
  }

  // Insert extra chunks right before the final 12-byte IEND chunk
  const prefix = basePng.subarray(0, basePng.length - 12);
  const iend = basePng.subarray(basePng.length - 12);
  const extra: Uint8Array[] = [];

  for (const [k, v] of options.textChunks ?? []) {
    const keyBytes = new TextEncoder().encode(k);
    const valBytes = new TextEncoder().encode(v);
    const payload = new Uint8Array(keyBytes.length + 1 + valBytes.length);
    payload.set(keyBytes, 0);
    payload[keyBytes.length] = 0;
    payload.set(valBytes, keyBytes.length + 1);
    extra.push(pngChunk('tEXt', payload));
  }

  if (options.withExifChunk) {
    const tiff = new Uint8Array([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00]);
    extra.push(pngChunk('eXIf', tiff));
  }

  const totalLen = prefix.length + extra.reduce((s, c) => s + c.length, 0) + iend.length;
  const result = new Uint8Array(totalLen);
  let cursor = 0;
  result.set(prefix, cursor);
  cursor += prefix.length;
  for (const c of extra) {
    result.set(c, cursor);
    cursor += c.length;
  }
  result.set(iend, cursor);
  return result;
}

/**
 * Minimal JPEG byte builder with selectable EXIF/GPS (0x8825), XMP APP1, or IPTC APP13 segments.
 */
export function buildSyntheticJpeg(options?: {
  withGps?: boolean;
  withXmp?: boolean;
  withIptc?: boolean;
}): Uint8Array {
  const segments: number[][] = [
    [0xff, 0xd8],
    [
      0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00,
      0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    ],
  ];

  if (options?.withGps) {
    const app1 = [
      0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
      0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
      0x01, 0x00,
      0x25, 0x88, 0x04, 0x00, 0x01, 0x00, 0x00, 0x00, 0x1a, 0x00, 0x00, 0x00,
    ];
    const len = app1.length + 2;
    segments.push([0xff, 0xe1, (len >> 8) & 0xff, len & 0xff, ...app1]);
  }

  if (options?.withXmp) {
    const xmp = new TextEncoder().encode('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>');
    const len = xmp.length + 2;
    segments.push([0xff, 0xe1, (len >> 8) & 0xff, len & 0xff, ...xmp]);
  }

  if (options?.withIptc) {
    const iptc = [0x50, 0x68, 0x6f, 0x74, 0x6f, 0x73, 0x68, 0x6f, 0x70, 0x20, 0x33, 0x2e, 0x30, 0x00];
    const len = iptc.length + 2;
    segments.push([0xff, 0xed, (len >> 8) & 0xff, len & 0xff, ...iptc]);
  }

  segments.push([
    0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00,
  ]);
  segments.push([0xff, 0xd9]);
  return new Uint8Array(segments.flat());
}

/**
 * Valid RIFF...WEBP container header (`VP8 ` or `VP8L` lossless).
 */
export function buildSyntheticWebP(lossless = false): Uint8Array {
  const chunkTag = lossless ? 'VP8L' : 'VP8 ';
  const bytes = new Uint8Array(24);
  bytes.set(new TextEncoder().encode('RIFF'), 0);
  bytes[4] = 16;
  bytes.set(new TextEncoder().encode('WEBP'), 8);
  bytes.set(new TextEncoder().encode(chunkTag), 12);
  bytes[16] = 4;
  return bytes;
}

/**
 * ISO BMFF `ftyp` header for HEIC/HEIF brand testing.
 */
export function buildSyntheticHeicHeader(
  brand: 'heic' | 'heix' | 'hevc' | 'mif1' | 'msf1' = 'heic'
): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([0x00, 0x00, 0x00, 0x18], 0);
  bytes.set(new TextEncoder().encode('ftyp'), 4);
  bytes.set(new TextEncoder().encode(brand), 8);
  return bytes;
}

/**
 * Generates an in-memory multi-page PDF with optional copyable text and metadata.
 */
export async function buildSyntheticPdf(options?: {
  pageTexts?: string[];
  author?: string;
  title?: string;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create({ updateMetadata: Boolean(options?.author || options?.title) });
  if (options?.author) pdf.setAuthor(options.author);
  if (options?.title) pdf.setTitle(options.title);

  const texts = options?.pageTexts ?? [''];
  const font = texts.some((t) => t.length > 0) ? await pdf.embedFont(StandardFonts.Helvetica) : null;

  for (const text of texts) {
    const page = pdf.addPage([612, 792]);
    if (text && font) {
      page.drawText(text, { x: 48, y: 720, size: 12, font });
    }
  }

  return new Uint8Array(await pdf.save());
}

/**
 * Generates an AES-256 PDF whose open/user password is empty ("") while an owner password
 * is set — reproducing the real-world "permissions-only" lock bypassable without a password.
 */
export async function buildBlankPasswordOwnerLockedPdf(text?: string): Promise<Uint8Array> {
  const { PDFDict, PDFHexString, PDFName, PDFRawStream } = await import('pdf-lib');
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const page = pdf.addPage([500, 300]);
  if (text) {
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    page.drawText(text, { x: 40, y: 200, size: 12, font });
  }
  const plain = new Uint8Array(
    await pdf.save({ useObjectStreams: false, updateFieldAppearances: false })
  );
  const loaded = await PDFDocument.load(plain, { updateMetadata: false });
  const subtle = globalThis.crypto.subtle;
  const enc = new TextEncoder();
  const rnd = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n));
  const cat = (...arrs: Uint8Array[]) => {
    const out = new Uint8Array(arrs.reduce((s, a) => s + a.length, 0));
    let o = 0;
    for (const a of arrs) {
      out.set(a, o);
      o += a.length;
    }
    return out;
  };
  const hex = (b: Uint8Array) =>
    Array.from(b, (x) => x.toString(16).padStart(2, '0').toUpperCase()).join('');
  const sha = async (d: Uint8Array) => new Uint8Array(await subtle.digest('SHA-256', new Uint8Array(d)));
  const aes = async (k: Uint8Array, iv: Uint8Array, d: Uint8Array) => {
    const key = await subtle.importKey('raw', new Uint8Array(k), { name: 'AES-CBC' }, false, ['encrypt']);
    return new Uint8Array(await subtle.encrypt({ name: 'AES-CBC', iv: new Uint8Array(iv) }, key, new Uint8Array(d)));
  };

  const fileKey = rnd(32);
  const uvs = rnd(8);
  const uks = rnd(8);
  const uBytes = cat(await sha(uvs), uvs, uks); // Empty user password ""
  const ueBytes = (await aes(await sha(uks), new Uint8Array(16), fileKey)).subarray(0, 32);

  const ownerBytes = enc.encode('OwnerOnly123');
  const ovs = rnd(8);
  const oks = rnd(8);
  const oBytes = cat(await sha(cat(ownerBytes, ovs, uBytes)), ovs, oks);
  const oeBytes = (await aes(await sha(cat(ownerBytes, oks, uBytes)), new Uint8Array(16), fileKey)).subarray(0, 32);

  const c = loaded.context;
  const ed = c.obj({
    Filter: PDFName.of('Standard'),
    V: c.obj(5),
    R: c.obj(5),
    Length: c.obj(256),
    P: c.obj(-3904),
    EncryptMetadata: c.obj(true),
    StmF: PDFName.of('StdCF'),
    StrF: PDFName.of('StdCF'),
    U: PDFHexString.of(hex(uBytes)),
    UE: PDFHexString.of(hex(ueBytes)),
    O: PDFHexString.of(hex(oBytes)),
    OE: PDFHexString.of(hex(oeBytes)),
    Perms: PDFHexString.of('00'.repeat(16)),
    CF: c.obj({
      StdCF: c.obj({
        AuthEvent: PDFName.of('DocOpen'),
        CFM: PDFName.of('AESV3'),
        Length: c.obj(32),
      }),
    }),
  });
  for (const [ref, obj] of c.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) {
      const iv = rnd(16);
      const cipher = cat(iv, await aes(fileKey, iv, obj.contents));
      const d = obj.dict.clone(c);
      d.set(PDFName.of('Length'), c.obj(cipher.length));
      c.assign(ref, PDFRawStream.of(d, cipher));
    } else if (obj instanceof PDFDict) {
      // Leave names/refs untouched for synthetic fixture
    }
  }
  c.trailerInfo.Encrypt = c.register(ed);
  c.trailerInfo.ID = c.obj([PDFHexString.of('AA'.repeat(16)), PDFHexString.of('AA'.repeat(16))]);
  return new Uint8Array(await loaded.save({ useObjectStreams: false, updateFieldAppearances: false }));
}
