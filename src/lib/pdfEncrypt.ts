import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRawStream,
  PDFRef,
  PDFString,
} from 'pdf-lib';

const TEXT_ENCODER = new TextEncoder();

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function toHexUpper(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0').toUpperCase();
  }
  return out;
}

function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  globalThis.crypto.getRandomValues(out);
  return out;
}

function requireWebCrypto(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      'WebCrypto AES encryption requires a secure browser context (HTTPS or localhost).'
    );
  }
  return subtle;
}

async function digestBytes(
  algorithm: 'SHA-256' | 'SHA-384' | 'SHA-512',
  data: Uint8Array
): Promise<Uint8Array> {
  const buf = await requireWebCrypto().digest(algorithm, new Uint8Array(data));
  return new Uint8Array(buf);
}

async function aesCbcEncrypt(
  keyBytes: Uint8Array,
  iv: Uint8Array,
  plaintext: Uint8Array
): Promise<Uint8Array> {
  const subtle = requireWebCrypto();
  const key = await subtle.importKey('raw', new Uint8Array(keyBytes), { name: 'AES-CBC' }, false, [
    'encrypt',
  ]);
  const encrypted = await subtle.encrypt(
    { name: 'AES-CBC', iv: new Uint8Array(iv) },
    key,
    new Uint8Array(plaintext)
  );
  return new Uint8Array(encrypted);
}

async function aesCbcNoPad(
  keyBytes: Uint8Array,
  iv: Uint8Array,
  plaintext: Uint8Array
): Promise<Uint8Array> {
  // WebCrypto AES-CBC always appends a PKCS#7 padding block; slicing preserves exact unpadded output when len % 16 === 0.
  const padded = await aesCbcEncrypt(keyBytes, iv, plaintext);
  const result = padded.slice(0, plaintext.length);
  padded.fill(0);
  return result;
}

/**
 * ISO 32000-2 Algorithm 2.B (PDF 2.0 /R 6) hardened password key-stretching hash.
 */
async function pdf20Hash(
  passwordBytes: Uint8Array,
  input: Uint8Array,
  userBytes: Uint8Array = new Uint8Array(0)
): Promise<Uint8Array> {
  let k = await digestBytes('SHA-256', input);
  let lastByte = 0;
  let i = 0;
  const zeroIv = new Uint8Array(16);

  try {
    while (i < 64 || lastByte > i - 32) {
      const combinedLength = passwordBytes.length + k.length + userBytes.length;
      const combined = new Uint8Array(combinedLength);
      combined.set(passwordBytes, 0);
      combined.set(k, passwordBytes.length);
      combined.set(userBytes, passwordBytes.length + k.length);

      // 64x tiling guarantees (combinedLength * 64) % 16 === 0 for unpadded AES-128-CBC.
      const k1 = new Uint8Array(combinedLength * 64);
      for (let j = 0, pos = 0; j < 64; j += 1, pos += combinedLength) {
        k1.set(combined, pos);
      }

      const aesKey = k.subarray(0, 16);
      const iv = k.subarray(16, 32);
      const e = await aesCbcNoPad(aesKey, iv, k1);
      lastByte = e[e.length - 1] ?? 0;

      let sum16 = 0;
      for (let b = 0; b < 16; b += 1) {
        sum16 += e[b];
      }
      const rem = sum16 % 3;
      const nextAlg = rem === 0 ? 'SHA-256' : rem === 1 ? 'SHA-384' : 'SHA-512';
      const nextK = await digestBytes(nextAlg, e);

      combined.fill(0);
      k1.fill(0);
      e.fill(0);
      k.fill(0);
      k = nextK;
      i += 1;
    }

    return k.slice(0, 32);
  } finally {
    zeroIv.fill(0);
    k.fill(0);
  }
}

async function aes256CbcNoPad32(keyBytes: Uint8Array, block32: Uint8Array): Promise<Uint8Array> {
  return aesCbcNoPad(keyBytes, new Uint8Array(16), block32);
}

async function aes256CbcPadStream(keyBytes: Uint8Array, plaintext: Uint8Array): Promise<Uint8Array> {
  const iv = randomBytes(16);
  const ciphertext = await aesCbcEncrypt(keyBytes, iv, plaintext);
  return concatBytes(iv, ciphertext);
}

async function encryptPdfValueStrings(
  val: unknown,
  fileKey: Uint8Array,
  encryptDict: PDFDict
): Promise<PDFHexString | null> {
  if (!val || val === encryptDict) return null;

  if (val instanceof PDFString || val instanceof PDFHexString) {
    const raw = val.asBytes();
    const enc = await aes256CbcPadStream(fileKey, raw);
    raw.fill(0);
    // Always encode encrypted string values as PDFHexString so unescaped '(', ')', '\' cannot corrupt PDF syntax.
    return PDFHexString.of(toHexUpper(enc));
  }

  if (val instanceof PDFArray) {
    const count = val.size();
    for (let i = 0; i < count; i += 1) {
      const replacement = await encryptPdfValueStrings(val.get(i), fileKey, encryptDict);
      if (replacement) {
        val.set(i, replacement);
      }
    }
    return null;
  }

  if (val instanceof PDFDict) {
    for (const key of val.keys()) {
      const replacement = await encryptPdfValueStrings(val.get(key), fileKey, encryptDict);
      if (replacement) {
        val.set(key, replacement);
      }
    }
  }
  return null;
}

/**
 * Encrypts serialized plain PDF bytes cleanly in RAM using ISO 32000-2 /V 5 /R 6
 * (AES-256-CBC with PDF 2.0 iterated key stretching, UTF-8 user password + unrecoverable random 32-byte owner secret).
 */
export async function encryptPdfBytesAes256(
  plainPdfBytes: Uint8Array,
  userPassword: string
): Promise<Uint8Array> {
  if (!userPassword || userPassword.length === 0) {
    return plainPdfBytes;
  }

  const pdf = await PDFDocument.load(plainPdfBytes, { updateMetadata: false });
  // Per ISO 32000-2 §7.6.4.3.3, UTF-8 password bytes are truncated at 127 bytes.
  const pwdBytes = TEXT_ENCODER.encode(userPassword).subarray(0, 127);
  const fileKey = randomBytes(32);
  const ownerSecret = randomBytes(32);
  let ueKey: Uint8Array | null = null;
  let oeKey: Uint8Array | null = null;

  try {
    const userValSalt = randomBytes(8);
    const userKeySalt = randomBytes(8);
    const uHash = await pdf20Hash(pwdBytes, concatBytes(pwdBytes, userValSalt));
    const uBytes = concatBytes(uHash, userValSalt, userKeySalt);
    uHash.fill(0);

    ueKey = await pdf20Hash(pwdBytes, concatBytes(pwdBytes, userKeySalt));
    const ueBytes = await aes256CbcNoPad32(ueKey, fileKey);

    // Use a strong 32-byte random owner secret so owner access cannot be bypassed or brute-forced.
    const ownerValSalt = randomBytes(8);
    const ownerKeySalt = randomBytes(8);
    const oHash = await pdf20Hash(
      ownerSecret,
      concatBytes(ownerSecret, ownerValSalt, uBytes),
      uBytes
    );
    const oBytes = concatBytes(oHash, ownerValSalt, ownerKeySalt);
    oHash.fill(0);

    oeKey = await pdf20Hash(ownerSecret, concatBytes(ownerSecret, ownerKeySalt, uBytes), uBytes);
    const oeBytes = await aes256CbcNoPad32(oeKey, fileKey);

    // /Perms: 16 bytes (32-bit LE P = -3904, upper 32 bits 0xFFFFFFFF, 'T', 'adb', 4 random bytes) under single-block AES-256.
    const permsPlain = new Uint8Array(16);
    const permsView = new DataView(permsPlain.buffer);
    permsView.setInt32(0, -3904, true);
    permsView.setUint32(4, 0xffffffff, true);
    permsPlain[8] = 0x54; // 'T' (/EncryptMetadata true)
    permsPlain[9] = 0x61; // 'a'
    permsPlain[10] = 0x64; // 'd'
    permsPlain[11] = 0x62; // 'b'
    permsPlain.set(randomBytes(4), 12);
    const permsEnc = await aesCbcNoPad(fileKey, new Uint8Array(16), permsPlain);
    permsPlain.fill(0);

    const context = pdf.context;
    const encryptDict = context.obj({});
    encryptDict.set(PDFName.of('Filter'), PDFName.of('Standard'));
    encryptDict.set(PDFName.of('V'), context.obj(5));
    encryptDict.set(PDFName.of('R'), context.obj(6));
    encryptDict.set(PDFName.of('Length'), context.obj(256));
    encryptDict.set(PDFName.of('P'), context.obj(-3904));
    encryptDict.set(PDFName.of('EncryptMetadata'), context.obj(true));
    encryptDict.set(PDFName.of('StmF'), PDFName.of('StdCF'));
    encryptDict.set(PDFName.of('StrF'), PDFName.of('StdCF'));
    encryptDict.set(PDFName.of('U'), PDFHexString.of(toHexUpper(uBytes)));
    encryptDict.set(PDFName.of('UE'), PDFHexString.of(toHexUpper(ueBytes)));
    encryptDict.set(PDFName.of('O'), PDFHexString.of(toHexUpper(oBytes)));
    encryptDict.set(PDFName.of('OE'), PDFHexString.of(toHexUpper(oeBytes)));
    encryptDict.set(PDFName.of('Perms'), PDFHexString.of(toHexUpper(permsEnc)));
    uBytes.fill(0);
    ueBytes.fill(0);
    oBytes.fill(0);
    oeBytes.fill(0);
    permsEnc.fill(0);

    const stdCf = context.obj({});
    stdCf.set(PDFName.of('AuthEvent'), PDFName.of('DocOpen'));
    stdCf.set(PDFName.of('CFM'), PDFName.of('AESV3'));
    stdCf.set(PDFName.of('Length'), context.obj(32));
    const cf = context.obj({});
    cf.set(PDFName.of('StdCF'), stdCf);
    encryptDict.set(PDFName.of('CF'), cf);

    // Encrypt all indirect objects before registering /Encrypt and /ID.
    const indirect = context.enumerateIndirectObjects();
    for (const [ref, obj] of indirect) {
      if (obj instanceof PDFRawStream) {
        const encStream = await aes256CbcPadStream(fileKey, obj.contents);
        const newDict = obj.dict.clone(context);
        newDict.set(PDFName.of('Length'), context.obj(encStream.length));
        await encryptPdfValueStrings(newDict, fileKey, encryptDict);
        context.assign(ref, PDFRawStream.of(newDict, encStream));
      } else {
        const replacement = await encryptPdfValueStrings(obj, fileKey, encryptDict);
        if (replacement) {
          context.assign(ref, replacement);
        }
      }
    }

    const encryptRef: PDFRef = context.register(encryptDict);
    context.trailerInfo.Encrypt = encryptRef;

    const docId = toHexUpper(randomBytes(16));
    const idObj = PDFHexString.of(docId);
    context.trailerInfo.ID = context.obj([idObj, idObj]);

    return pdf.save({ useObjectStreams: false, updateFieldAppearances: false });
  } finally {
    pwdBytes.fill(0);
    fileKey.fill(0);
    ownerSecret.fill(0);
    ueKey?.fill(0);
    oeKey?.fill(0);
  }
}
