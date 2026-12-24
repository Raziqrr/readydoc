import { sniffMagicBytes, type DetectedKind } from './ingest';
import { LEAK_REPORT_COPY } from '../copy/leakReport';

export type LeakVerdict = 'clean' | 'warning' | 'high-risk';

export interface LeakFinding {
  severity: 'high' | 'warn' | 'ok';
  title: string;
  detail: string;
  allowOpenWithoutPassword?: boolean;
}

export interface JpegMetadataSummary {
  hasExif: boolean;
  hasGpsTag: boolean;
  hasXmp: boolean;
  hasComment: boolean;
  appSegmentCount: number;
}

export interface PngMetadataSummary {
  textKeys: string[];
  hasExifChunk: boolean;
}

export interface PdfPageInspection {
  pageNumber: number;
  text: string;
  annotationCount: number;
}

export interface PdfSecurityAssessment {
  isEncrypted: boolean;
  algorithmLabel?: string;
  hasEmptyUserPassword: boolean;
  weakEncryption: boolean;
  encryptMetadataFalse: boolean;
  identityFilterBypass?: boolean;
  trivialPasswordCracked?: boolean;
  strippedIncrementalEncryption?: boolean;
  plaintextStreamOrXmpLeak?: boolean;
  encryptionObjUnresolved?: boolean;
  encryptionV?: number;
  encryptionR?: number;
}

export interface VerifiedProtectionItem {
  method: string;
  detail: string;
}

export type SecurityPostureStatus =
  | 'strong-password'
  | 'weak-or-bypassable'
  | 'unencrypted-clean'
  | 'leaks-found';

export interface PdfLeakAnalysis {
  pageCount: number;
  selectablePageCount: number;
  totalSelectableChars: number;
  annotationCount: number;
  metadataKeys: string[];
  hasXmpMetadata: boolean;
  metadataReadError?: boolean;
  security?: PdfSecurityAssessment;
  previewSnippets: Array<{ pageNumber: number; excerpt: string }>;
}

export class PdfPasswordRequiredError extends Error {
  readonly reason: 'need-password' | 'incorrect-password';

  constructor(reason: 'need-password' | 'incorrect-password' = 'need-password') {
    super(
      reason === 'incorrect-password'
        ? LEAK_REPORT_COPY.errors.passwordWrong
        : LEAK_REPORT_COPY.errors.passwordRequired
    );
    this.name = 'PdfPasswordRequiredError';
    this.reason = reason;
  }
}

export interface LeakCheckReport {
  file: File;
  fileSizeBytes: number;
  kind: DetectedKind;
  verdict: LeakVerdict;
  headline: string;
  summary: string;
  findings: LeakFinding[];
  recommendedTab: 'redact' | 'export';
  securityStatus?: SecurityPostureStatus;
  canOpenWithoutPassword?: boolean;
  verifiedProtections?: VerifiedProtectionItem[];
}

export const TRIVIAL_PDF_PASSWORDS = ['1234', '123456', '0000', 'password', 'admin'] as const;

const ASCII_DECODER = new TextDecoder('latin1');
const ASCII_ENCODER = new TextEncoder();
const MAX_EXCERPT_CHARS = 120;
const STREAM_SAMPLE_BYTES = 4096;
const MAX_STREAM_DECODE_BYTES = 65_536;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractPdfDictSlice(
  source: string,
  openOffset: number,
  maxScan = 32_768
): { slice: string; endOffset: number } | null {
  if (source[openOffset] !== '<' || source[openOffset + 1] !== '<') {
    return null;
  }
  const limit = Math.min(source.length, openOffset + maxScan);
  let depth = 0;
  let inString = false;
  let parenDepth = 0;

  for (let i = openOffset; i < limit; i += 1) {
    const ch = source[i];
    if (inString) {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === '(') {
        parenDepth += 1;
      } else if (ch === ')') {
        parenDepth -= 1;
        if (parenDepth <= 0) {
          inString = false;
          parenDepth = 0;
        }
      }
      continue;
    }

    if (ch === '%') {
      while (i < limit && source[i] !== '\n' && source[i] !== '\r') {
        i += 1;
      }
      continue;
    }
    if (ch === '(') {
      inString = true;
      parenDepth = 1;
      continue;
    }
    if (ch === '<' && source[i + 1] === '<') {
      depth += 1;
      i += 1;
      continue;
    }
    if (ch === '>' && source[i + 1] === '>') {
      depth -= 1;
      i += 1;
      if (depth === 0) {
        return { slice: source.slice(openOffset, i + 1), endOffset: i + 1 };
      }
    }
  }
  return null;
}

function stripNestedPdfDicts(dictSlice: string): string {
  if (!dictSlice.startsWith('<<') || !dictSlice.endsWith('>>')) return dictSlice;
  let out = '<<';
  let depth = 1;
  let inString = false;
  let parenDepth = 0;

  for (let i = 2; i < dictSlice.length - 2; i += 1) {
    const ch = dictSlice[i];
    if (inString) {
      if (ch === '\\') {
        if (depth === 1) out += ch + (dictSlice[i + 1] ?? '');
        i += 1;
        continue;
      }
      if (ch === '(') parenDepth += 1;
      else if (ch === ')') {
        parenDepth -= 1;
        if (parenDepth <= 0) {
          inString = false;
          parenDepth = 0;
        }
      }
      if (depth === 1) out += ch;
      continue;
    }
    if (ch === '(') {
      inString = true;
      parenDepth = 1;
      if (depth === 1) out += ch;
      continue;
    }
    if (ch === '<' && dictSlice[i + 1] === '<') {
      depth += 1;
      if (depth === 2) out += '<<';
      i += 1;
      continue;
    }
    if (ch === '>' && dictSlice[i + 1] === '>') {
      if (depth === 2) out += '>>';
      depth = Math.max(1, depth - 1);
      i += 1;
      continue;
    }
    if (depth === 1) out += ch;
  }
  return `${out}>>`;
}

function findEnclosingDictAt(boundedText: string, targetOffset: number): { start: number; slice: string } | null {
  const searchStart = Math.max(0, targetOffset - 4096);
  let pos = boundedText.indexOf('<<', searchStart);
  let best: { start: number; slice: string } | null = null;
  while (pos !== -1 && pos <= targetOffset) {
    const parsed = extractPdfDictSlice(boundedText, pos);
    if (parsed && parsed.endOffset > targetOffset) {
      best = { start: pos, slice: parsed.slice };
    }
    pos = boundedText.indexOf('<<', pos + 2);
  }
  return best;
}

function resolveCfFilterCfm(cfDictSlice: string | null, filterName: string | undefined): string | null {
  if (!filterName) return null;
  if (filterName === 'Identity') return 'Identity';
  if (!cfDictSlice) return null;
  const subRe = new RegExp(`/${escapeRegExp(filterName)}\\s*(<<)`);
  const subMatch = subRe.exec(cfDictSlice);
  if (!subMatch) return null;
  const openIdx = subMatch.index + subMatch[0].length - 2;
  const parsed = extractPdfDictSlice(cfDictSlice, openIdx);
  if (!parsed) return null;
  const topSub = stripNestedPdfDicts(parsed.slice);
  const cfmMatch = /\/CFM\s*\/([^\s/<>\[\]()]+)/.exec(topSub);
  return cfmMatch?.[1] ?? 'None';
}

function indexOfAsciiBytes(
  haystack: Uint8Array,
  needleStr: string,
  fromIndex = 0,
  toIndex = haystack.length
): number {
  const needle = ASCII_ENCODER.encode(needleStr);
  const nLen = needle.length;
  if (nLen === 0) return fromIndex;
  const limit = Math.min(toIndex, haystack.length) - nLen;
  const first = needle[0];
  outer: for (let i = Math.max(0, fromIndex); i <= limit; i += 1) {
    if (haystack[i] !== first) continue;
    for (let j = 1; j < nLen; j += 1) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

/**
 * Zero-copy raw-byte scan detecting unencrypted XMP metadata packets or high-ASCII
 * content streams containing plaintext text operators inside supposedly encrypted PDFs.
 */
export function detectPlaintextPdfLeaks(bytes: Uint8Array): {
  hasPlaintextXmp: boolean;
  hasPlaintextTextStream: boolean;
} {
  const hasPlaintextXmp =
    indexOfAsciiBytes(bytes, '<x:xmpmeta') !== -1 || indexOfAsciiBytes(bytes, '<?xpacket') !== -1;

  let hasPlaintextTextStream = false;
  let searchPos = 0;

  while (searchPos < bytes.length) {
    const streamIdx = indexOfAsciiBytes(bytes, 'stream', searchPos);
    if (streamIdx === -1) break;

    const prev = streamIdx > 0 ? bytes[streamIdx - 1] : 0x20;
    const isPrevBoundary =
      prev === 0x0a || prev === 0x0d || prev === 0x20 || prev === 0x09 || prev === 0x3e; // '>'
    if (!isPrevBoundary) {
      searchPos = streamIdx + 6;
      continue;
    }

    let payloadStart = streamIdx + 6;
    if (bytes[payloadStart] === 0x0d && bytes[payloadStart + 1] === 0x0a) {
      payloadStart += 2;
    } else if (bytes[payloadStart] === 0x0a || bytes[payloadStart] === 0x0d) {
      payloadStart += 1;
    } else {
      searchPos = streamIdx + 6;
      continue;
    }

    const endstreamIdx = indexOfAsciiBytes(bytes, 'endstream', payloadStart);
    if (endstreamIdx === -1) break;

    const headerSlice = ASCII_DECODER.decode(
      bytes.subarray(Math.max(0, streamIdx - 512), streamIdx)
    );
    const dictStart = headerSlice.lastIndexOf('<<');
    const streamDict = dictStart !== -1 ? headerSlice.slice(dictStart) : headerSlice;
    const skipStream =
      /\/Subtype\s*\/Image\b/.test(streamDict) ||
      /\/Type\s*\/(?:XRef|ObjStm)\b/.test(streamDict);

    if (!skipStream) {
      const sampleEnd = Math.min(endstreamIdx, payloadStart + STREAM_SAMPLE_BYTES);
      const sampleLen = sampleEnd - payloadStart;
      if (sampleLen > 0) {
        let asciiCount = 0;
        for (let i = payloadStart; i < sampleEnd; i += 1) {
          const b = bytes[i];
          if (b >= 0x09 && b <= 0x7e) {
            asciiCount += 1;
          }
        }
        if (asciiCount / sampleLen >= 0.9) {
          const decoded = ASCII_DECODER.decode(
            bytes.subarray(payloadStart, Math.min(endstreamIdx, payloadStart + MAX_STREAM_DECODE_BYTES))
          );
          if (/\bBT\b[\s\S]*?\b(?:Tj|TJ)\b[\s\S]*?\bET\b/.test(decoded)) {
            hasPlaintextTextStream = true;
            break;
          }
        }
      }
    }

    searchPos = endstreamIdx + 9;
  }

  return { hasPlaintextXmp, hasPlaintextTextStream };
}

function readUint16(bytes: Uint8Array, offset: number, littleEndian: boolean): number {
  if (offset < 0 || offset + 1 >= bytes.length) return 0;
  return littleEndian
    ? bytes[offset] | (bytes[offset + 1] << 8)
    : (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint32(bytes: Uint8Array, offset: number, littleEndian: boolean): number {
  if (offset < 0 || offset + 3 >= bytes.length) return 0;
  return littleEndian
    ? (bytes[offset] |
        (bytes[offset + 1] << 8) |
        (bytes[offset + 2] << 16) |
        (bytes[offset + 3] << 24)) >>>
        0
    : ((bytes[offset] << 24) |
        (bytes[offset + 1] << 16) |
        (bytes[offset + 2] << 8) |
        bytes[offset + 3]) >>>
        0;
}

function hasGpsPointerInExifTiff(tiff: Uint8Array): boolean {
  if (tiff.length < 10) return false;
  const isLittle = tiff[0] === 0x49 && tiff[1] === 0x49;
  const isBig = tiff[0] === 0x4d && tiff[1] === 0x4d;
  if (!isLittle && !isBig) return false;
  if (readUint16(tiff, 2, isLittle) !== 42) return false;

  const ifd0Offset = readUint32(tiff, 4, isLittle);
  if (ifd0Offset < 8 || ifd0Offset + 2 > tiff.length) return false;

  const entryCount = readUint16(tiff, ifd0Offset, isLittle);
  for (let i = 0; i < entryCount; i += 1) {
    const entryOffset = ifd0Offset + 2 + i * 12;
    if (entryOffset + 12 > tiff.length) break;
    const tag = readUint16(tiff, entryOffset, isLittle);
    if (tag === 0x8825) return true;
  }
  return false;
}

export function inspectJpegExifBytes(bytes: Uint8Array): JpegMetadataSummary {
  const result: JpegMetadataSummary = {
    hasExif: false,
    hasGpsTag: false,
    hasXmp: false,
    hasComment: false,
    appSegmentCount: 0,
  };
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return result;
  }

  let offset = 2;
  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) break;
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= bytes.length) break;
    const marker = bytes[offset];
    offset += 1;

    // SOS (0xDA) starts compressed scan stream; EOI (0xD9) ends image.
    if (marker === 0xda || marker === 0xd9) break;
    // Standalone markers without length field (RST0-RST7, TEM, SOI).
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      continue;
    }
    if (offset + 1 >= bytes.length) break;
    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
    if (segmentLength < 2 || offset + segmentLength > bytes.length) break;

    const payloadStart = offset + 2;
    const payload = bytes.subarray(payloadStart, offset + segmentLength);

    if (marker === 0xfe) {
      result.hasComment = true;
    }

    const isIccProfile =
      marker === 0xe2 &&
      payload.length >= 12 &&
      ASCII_DECODER.decode(payload.subarray(0, 12)) === 'ICC_PROFILE\0';

    if (marker >= 0xe1 && marker <= 0xef && !isIccProfile) {
      result.appSegmentCount += 1;
    }
    if (marker === 0xe1 && payload.length >= 6) {
      const prefix6 = ASCII_DECODER.decode(payload.subarray(0, 6));
      if (prefix6 === 'Exif\0\0') {
        result.hasExif = true;
        if (hasGpsPointerInExifTiff(payload.subarray(6))) {
          result.hasGpsTag = true;
        }
      } else {
        const prefix29 = ASCII_DECODER.decode(payload.subarray(0, Math.min(29, payload.length)));
        if (prefix29.startsWith('http://ns.adobe.com/xap/1.0/')) {
          result.hasXmp = true;
        }
      }
    }
    if (marker === 0xed) {
      result.hasExif = true;
    }

    offset += segmentLength;
  }

  return result;
}

export function inspectPngMetadataChunks(bytes: Uint8Array): PngMetadataSummary {
  const result: PngMetadataSummary = { textKeys: [], hasExifChunk: false };
  if (
    bytes.length < 8 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47
  ) {
    return result;
  }

  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = readUint32(bytes, offset, false);
    const type = ASCII_DECODER.decode(bytes.subarray(offset + 4, offset + 8));
    const dataStart = offset + 8;
    const nextOffset = dataStart + length + 4;
    if (nextOffset > bytes.length || nextOffset <= offset) break;

    if (type === 'eXIf') {
      result.hasExifChunk = true;
    } else if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
      const data = bytes.subarray(dataStart, dataStart + Math.min(length, 48));
      const nullIdx = data.indexOf(0);
      const rawKey = ASCII_DECODER.decode(nullIdx > 0 ? data.subarray(0, nullIdx) : data).trim();
      if (rawKey && !result.textKeys.includes(rawKey)) {
        result.textKeys.push(rawKey);
      }
    } else if (type === 'IEND') {
      break;
    }

    offset = nextOffset;
  }

  return result;
}

const SYNTHETIC_PDFJS_INFO_KEYS = new Set([
  'PDFFormatVersion',
  'EncryptFilterName',
  'IsLinearized',
  'IsAcroFormPresent',
  'IsXFAPresent',
  'IsCollectionPresent',
  'IsSignaturesPresent',
  'Custom',
]);

function extractPdfMetadataKeys(info: Record<string, unknown> | null): string[] {
  if (!info) return [];
  const keys: string[] = [];

  for (const [key, val] of Object.entries(info)) {
    if (SYNTHETIC_PDFJS_INFO_KEYS.has(key)) continue;
    if (typeof val === 'string' && val.trim().length > 0) {
      keys.push(key);
    }
  }

  const custom = info.Custom;
  if (custom instanceof Map) {
    for (const [k, v] of custom.entries()) {
      if (v !== null && v !== undefined && String(v).trim().length > 0) {
        keys.push(`Custom:${String(k)}`);
      }
    }
  } else if (custom && typeof custom === 'object') {
    for (const [k, v] of Object.entries(custom as Record<string, unknown>)) {
      if (v !== null && v !== undefined && String(v).trim().length > 0) {
        keys.push(`Custom:${k}`);
      }
    }
  }

  if (info.IsAcroFormPresent === true) keys.push('AcroForm');
  if (info.IsXFAPresent === true) keys.push('XFA form');
  return keys;
}

export function inspectPdfEncryptionHeader(
  bytes: Uint8Array,
  runtimeContext?: { encryptFilterName?: string; isCollectionPresent?: boolean }
): {
  isEncrypted: boolean;
  algorithmLabel?: string;
  weakEncryption: boolean;
  encryptMetadataFalse: boolean;
  identityFilterBypass: boolean;
  strippedIncrementalEncryption: boolean;
  encryptionObjUnresolved: boolean;
  encryptionV?: number;
  encryptionR?: number;
} {
  const fullText = ASCII_DECODER.decode(bytes);
  const eofIdx = fullText.lastIndexOf('%%EOF');
  const boundedText = eofIdx !== -1 ? fullText.slice(0, eofIdx) : fullText;

  const trailerDicts: Array<{ start: number; dict: string }> = [];
  const trailerRe = /\btrailer\s*(<<)/g;
  let tm: RegExpExecArray | null;
  while ((tm = trailerRe.exec(boundedText)) !== null) {
    const openOffset = tm.index + tm[0].length - 2;
    const parsed = extractPdfDictSlice(boundedText, openOffset);
    if (parsed) {
      trailerDicts.push({ start: openOffset, dict: parsed.slice });
    }
  }

  const xrefTypeRe = /\/Type\s*\/XRef\b/g;
  let xm: RegExpExecArray | null;
  while ((xm = xrefTypeRe.exec(boundedText)) !== null) {
    const enclosing = findEnclosingDictAt(boundedText, xm.index);
    if (enclosing && !trailerDicts.some((t) => t.start === enclosing.start)) {
      trailerDicts.push({ start: enclosing.start, dict: enclosing.slice });
    }
  }
  trailerDicts.sort((a, b) => a.start - b.start);

  const finalTrailer = trailerDicts[trailerDicts.length - 1];
  const hasPriorEncrypt =
    trailerDicts.length > 1 &&
    trailerDicts
      .slice(0, -1)
      .some((t) => /\/Encrypt\s+(?:\d+\s+\d+\s+R\b|<<)/.test(stripNestedPdfDicts(t.dict)));

  const finalTrailerTop = finalTrailer ? stripNestedPdfDicts(finalTrailer.dict) : null;
  const finalEncryptRefMatch = finalTrailerTop
    ? /\/Encrypt\s+(\d+)\s+(\d+)\s+R\b/.exec(finalTrailerTop)
    : null;
  const hasInlineEncrypt =
    !finalEncryptRefMatch && Boolean(finalTrailerTop && /\/Encrypt\s*<</.test(finalTrailerTop));
  const fallbackRuntimeEncrypted = Boolean(runtimeContext?.encryptFilterName);
  const strippedIncrementalEncryption =
    !finalEncryptRefMatch && !hasInlineEncrypt && !fallbackRuntimeEncrypted && hasPriorEncrypt;

  if (!finalEncryptRefMatch && !hasInlineEncrypt) {
    return {
      isEncrypted: fallbackRuntimeEncrypted,
      ...(fallbackRuntimeEncrypted
        ? { algorithmLabel: runtimeContext?.encryptFilterName ?? 'Encrypted' }
        : {}),
      weakEncryption: fallbackRuntimeEncrypted,
      encryptMetadataFalse: false,
      identityFilterBypass: false,
      strippedIncrementalEncryption,
      encryptionObjUnresolved: fallbackRuntimeEncrypted,
    };
  }

  let dictBody: string | null = null;
  if (hasInlineEncrypt && finalTrailer) {
    const inlineMatch = /\/Encrypt\s*(<<)/.exec(finalTrailer.dict);
    if (inlineMatch) {
      const parsed = extractPdfDictSlice(
        finalTrailer.dict,
        inlineMatch.index + inlineMatch[0].length - 2
      );
      if (parsed) {
        dictBody = parsed.slice;
      }
    }
  } else if (finalEncryptRefMatch) {
    const objNum = finalEncryptRefMatch[1];
    const genNum = finalEncryptRefMatch[2];
    const objRe = new RegExp(`(?:^|[\\r\\n\\s])${objNum}\\s+${genNum}\\s+obj\\b`, 'g');
    let lastObjStart = -1;
    let om: RegExpExecArray | null;
    while ((om = objRe.exec(boundedText)) !== null) {
      lastObjStart = om.index + om[0].length;
    }

    if (lastObjStart !== -1) {
      const openRel = boundedText.slice(lastObjStart, lastObjStart + 64).indexOf('<<');
      if (openRel !== -1) {
        const parsed = extractPdfDictSlice(boundedText, lastObjStart + openRel);
        if (parsed) {
          dictBody = parsed.slice;
        }
      }
    }
  }

  const topDict = dictBody ? stripNestedPdfDicts(dictBody) : null;
  if (!dictBody || !topDict || (!/\/Filter\b/.test(topDict) && !/\/V\s+\d+/.test(topDict))) {
    return {
      isEncrypted: true,
      algorithmLabel: runtimeContext?.encryptFilterName ?? 'Unresolved /ObjStm',
      weakEncryption: true,
      encryptMetadataFalse: false,
      identityFilterBypass: false,
      strippedIncrementalEncryption: false,
      encryptionObjUnresolved: true,
    };
  }

  const v = Number(/\/V\s+(\d+)/.exec(topDict)?.[1] ?? NaN);
  const r = Number(/\/R\s+(\d+)/.exec(topDict)?.[1] ?? NaN);
  const keyLen = Number(/\/Length\s+(\d+)/.exec(topDict)?.[1] ?? NaN);
  const encryptMetadataFalse = /\/EncryptMetadata\s+false\b/.test(topDict);

  const cfMatch = /\/CF\s*(<<)/.exec(dictBody);
  const cfDict = cfMatch
    ? (extractPdfDictSlice(dictBody, cfMatch.index + cfMatch[0].length - 2)?.slice ?? null)
    : null;

  const stmf = /\/StmF\s*\/([^\s/<>\[\]()]+)/.exec(topDict)?.[1];
  const strf = /\/StrF\s*\/([^\s/<>\[\]()]+)/.exec(topDict)?.[1];
  const eff = /\/EFF\s*\/([^\s/<>\[\]()]+)/.exec(topDict)?.[1];

  const stmCfm = resolveCfFilterCfm(cfDict, stmf);
  const strCfm = resolveCfFilterCfm(cfDict, strf);
  const effCfm = resolveCfFilterCfm(cfDict, eff);

  const collectionBypass =
    Boolean(runtimeContext?.isCollectionPresent) &&
    effCfm !== 'AESV3' &&
    effCfm !== 'AESV2';

  const identityFilterBypass =
    stmf === 'Identity' ||
    strf === 'Identity' ||
    stmCfm === 'Identity' ||
    strCfm === 'Identity' ||
    stmCfm === 'None' ||
    strCfm === 'None' ||
    (eff !== undefined && (eff === 'Identity' || effCfm === 'None')) ||
    collectionBypass;

  let algorithmLabel = 'Encrypted';
  let weakEncryption = encryptMetadataFalse || identityFilterBypass;

  if (identityFilterBypass) {
    algorithmLabel = 'Unencrypted Identity/None filter';
    weakEncryption = true;
  } else if (v === 5 || stmCfm === 'AESV3' || strCfm === 'AESV3') {
    algorithmLabel = Number.isFinite(r) ? `AES-256 R${r}` : 'AES-256';
  } else if ((v === 4 && (stmCfm === 'AESV2' || strCfm === 'AESV2')) || stmCfm === 'AESV2') {
    if (Number.isFinite(keyLen) && keyLen < 128) {
      algorithmLabel = `AES-${keyLen} (weak)`;
      weakEncryption = true;
    } else {
      algorithmLabel = Number.isFinite(r) ? `AES-128 R${r}` : 'AES-128 R4';
    }
  } else if (v === 1 || (v === 2 && (Number.isFinite(keyLen) ? keyLen < 128 : true))) {
    algorithmLabel = `RC4-${Number.isFinite(keyLen) ? keyLen : 40} (weak)`;
    weakEncryption = true;
  } else if (stmCfm === 'V2' || strCfm === 'V2' || v === 2 || v === 3) {
    algorithmLabel = 'RC4-128 (legacy)';
    weakEncryption = true;
  } else {
    weakEncryption = true;
  }

  return {
    isEncrypted: true,
    algorithmLabel,
    weakEncryption,
    encryptMetadataFalse,
    identityFilterBypass,
    strippedIncrementalEncryption: false,
    encryptionObjUnresolved: false,
    ...(Number.isFinite(v) ? { encryptionV: v } : {}),
    ...(Number.isFinite(r) ? { encryptionR: r } : {}),
  };
}

export function analyzePdfInspectionData(
  pages: PdfPageInspection[],
  info: Record<string, unknown> | null,
  hasXmpMetadata: boolean,
  metadataReadError = false,
  security?: PdfSecurityAssessment
): PdfLeakAnalysis {
  let selectablePageCount = 0;
  let totalSelectableChars = 0;
  let annotationCount = 0;
  const previewSnippets: Array<{ pageNumber: number; excerpt: string }> = [];

  for (const page of pages) {
    const collapsed = page.text.replace(/\s+/g, ' ').trim();
    if (collapsed.length > 0) {
      selectablePageCount += 1;
      totalSelectableChars += collapsed.length;
      if (previewSnippets.length < 3) {
        previewSnippets.push({
          pageNumber: page.pageNumber,
          excerpt:
            collapsed.length > MAX_EXCERPT_CHARS
              ? `${collapsed.slice(0, MAX_EXCERPT_CHARS).trim()}…`
              : collapsed,
        });
      }
    }
    annotationCount += page.annotationCount;
  }

  const metadataKeys = extractPdfMetadataKeys(info);

  return {
    pageCount: pages.length,
    selectablePageCount,
    totalSelectableChars,
    annotationCount,
    metadataKeys,
    hasXmpMetadata,
    ...(metadataReadError ? { metadataReadError: true } : {}),
    ...(security ? { security } : {}),
    previewSnippets,
  };
}

export function buildPdfReport(file: File, analysis: PdfLeakAnalysis): LeakCheckReport {
  const findings: LeakFinding[] = [];
  const hasSelectableText = analysis.totalSelectableChars > 0;

  if (hasSelectableText && analysis.annotationCount > 0) {
    findings.push({
      severity: 'high',
      title: LEAK_REPORT_COPY.pdf.overlays(analysis.annotationCount, analysis.totalSelectableChars.toLocaleString('en-US')),
      detail:
        LEAK_REPORT_COPY.pdf.overlaysDetail,
    });
  } else if (hasSelectableText) {
    const sample = analysis.previewSnippets[0];
    findings.push({
      severity: 'high',
      title: LEAK_REPORT_COPY.pdf.selectable(analysis.selectablePageCount, analysis.pageCount),
      detail: sample
        ? LEAK_REPORT_COPY.pdf.sampleText(sample.pageNumber, sample.excerpt)
        : LEAK_REPORT_COPY.pdf.copyable(analysis.totalSelectableChars.toLocaleString('en-US')),
    });
  } else {
    findings.push({
      severity: 'ok',
      title: LEAK_REPORT_COPY.pdf.noText,
      detail: LEAK_REPORT_COPY.pdf.noTextDetail,
    });
  }

  if (analysis.annotationCount > 0 && !hasSelectableText) {
    findings.push({
      severity: 'warn',
      title: LEAK_REPORT_COPY.pdf.annotations(analysis.annotationCount),
      detail: LEAK_REPORT_COPY.pdf.annotationsDetail,
    });
  }

  if (analysis.metadataReadError) {
    findings.push({
      severity: 'warn',
      title: LEAK_REPORT_COPY.pdf.metadataUnreadable,
      detail: LEAK_REPORT_COPY.pdf.metadataUnreadableDetail,
    });
  } else if (analysis.metadataKeys.length > 0 || analysis.hasXmpMetadata) {
    const labels = [
      ...analysis.metadataKeys,
      ...(analysis.hasXmpMetadata ? [LEAK_REPORT_COPY.pdf.xmpStream] : []),
    ];
    findings.push({
      severity: 'warn',
      title: LEAK_REPORT_COPY.pdf.metadata,
      detail: LEAK_REPORT_COPY.pdf.metadataFields(labels.join(', ')),
    });
  } else {
    findings.push({
      severity: 'ok',
      title: LEAK_REPORT_COPY.pdf.noMetadata,
      detail: LEAK_REPORT_COPY.pdf.noMetadataDetail,
    });
  }

  const hasIdentityBypass = Boolean(analysis.security?.identityFilterBypass);
  const hasTrivialCrack = Boolean(analysis.security?.trivialPasswordCracked);
  const hasStrippedIncremental = Boolean(analysis.security?.strippedIncrementalEncryption);
  const hasPlaintextLeak = Boolean(analysis.security?.plaintextStreamOrXmpLeak);

  if (hasStrippedIncremental) {
    findings.push({
      severity: 'high',
      title: LEAK_REPORT_COPY.lock.stripped,
      detail:
        LEAK_REPORT_COPY.lock.strippedDetail,
      allowOpenWithoutPassword: true,
    });
  }

  if (analysis.security?.isEncrypted) {
    if (hasTrivialCrack) {
      findings.push({
        severity: 'high',
        title: LEAK_REPORT_COPY.lock.trivialPassword,
        detail:
          LEAK_REPORT_COPY.lock.trivialPasswordDetail,
        allowOpenWithoutPassword: true,
      });
    }
    if (analysis.security.hasEmptyUserPassword || hasIdentityBypass) {
      findings.push({
        severity: 'high',
        title: hasIdentityBypass
          ? LEAK_REPORT_COPY.lock.identityFilter
          : LEAK_REPORT_COPY.lock.blankPassword,
        detail: hasIdentityBypass
          ? LEAK_REPORT_COPY.lock.identityFilterDetail(analysis.security.algorithmLabel)
          : LEAK_REPORT_COPY.lock.blankPasswordDetail(analysis.security.algorithmLabel),
        allowOpenWithoutPassword: true,
      });
    } else if (!hasTrivialCrack && analysis.security.weakEncryption) {
      findings.push({
        severity: 'warn',
        title: LEAK_REPORT_COPY.lock.weak(analysis.security.algorithmLabel),
        detail: analysis.security.encryptionObjUnresolved
          ? LEAK_REPORT_COPY.lock.unresolvedDetail
          : analysis.security.encryptMetadataFalse
            ? LEAK_REPORT_COPY.lock.partialDetail
            : LEAK_REPORT_COPY.lock.legacyDetail,
      });
    } else if (!hasTrivialCrack) {
      findings.push({
        severity: 'ok',
        title: LEAK_REPORT_COPY.lock.verified(analysis.security.algorithmLabel),
        detail: LEAK_REPORT_COPY.lock.verifiedDetail,
      });
    }
  }

  if (hasPlaintextLeak) {
    findings.push({
      severity: 'high',
      title: LEAK_REPORT_COPY.lock.plaintext,
      detail:
        LEAK_REPORT_COPY.lock.plaintextDetail,
    });
  }

  const hasPasswordBypass =
    Boolean(analysis.security?.hasEmptyUserPassword) ||
    hasIdentityBypass ||
    hasTrivialCrack ||
    hasStrippedIncremental;
  const verdict: LeakVerdict =
    hasSelectableText || hasPasswordBypass || hasPlaintextLeak
      ? 'high-risk'
      : analysis.annotationCount > 0 ||
          analysis.metadataKeys.length > 0 ||
          analysis.hasXmpMetadata ||
          Boolean(analysis.metadataReadError) ||
          Boolean(analysis.security?.weakEncryption)
        ? 'warning'
        : 'clean';

  const hasStrongPassword =
    Boolean(analysis.security?.isEncrypted) &&
    !hasPasswordBypass &&
    !hasPlaintextLeak &&
    !Boolean(analysis.security?.weakEncryption);

  const verifiedProtections: VerifiedProtectionItem[] = [];
  if (verdict === 'clean') {
    verifiedProtections.push(
      {
        method: LEAK_REPORT_COPY.methods.text,
        detail: LEAK_REPORT_COPY.methods.textDetail,
      },
      {
        method: LEAK_REPORT_COPY.methods.markup,
        detail: LEAK_REPORT_COPY.methods.markupDetail,
      },
      {
        method: LEAK_REPORT_COPY.methods.metadata,
        detail: LEAK_REPORT_COPY.methods.metadataDetail,
      }
    );
    if (hasStrongPassword) {
      verifiedProtections.unshift(
        {
          method: LEAK_REPORT_COPY.methods.blankPassword,
          detail: LEAK_REPORT_COPY.methods.blankPasswordDetail,
        },
        {
          method: LEAK_REPORT_COPY.methods.permissions,
          detail: LEAK_REPORT_COPY.methods.permissionsDetail(analysis.security?.algorithmLabel),
        }
      );
    }
  }

  const securityStatus: SecurityPostureStatus =
    verdict === 'clean'
      ? hasStrongPassword
        ? 'strong-password'
        : 'unencrypted-clean'
      : hasPasswordBypass || Boolean(analysis.security?.weakEncryption)
        ? 'weak-or-bypassable'
        : 'leaks-found';

  const headline =
    verdict === 'high-risk'
      ? hasSelectableText
        ? LEAK_REPORT_COPY.pdfHeadline.text
        : LEAK_REPORT_COPY.pdfHeadline.bypass
      : verdict === 'warning'
        ? LEAK_REPORT_COPY.pdfHeadline.caution
        : LEAK_REPORT_COPY.pdfHeadline.pass;

  const summary =
    verdict === 'high-risk'
      ? hasSelectableText
        ? LEAK_REPORT_COPY.pdfSummary.text
        : LEAK_REPORT_COPY.pdfSummary.bypass
      : verdict === 'warning'
        ? LEAK_REPORT_COPY.pdfSummary.caution
        : hasStrongPassword
          ? LEAK_REPORT_COPY.pdfSummary.encryptedPass
          : LEAK_REPORT_COPY.pdfSummary.pass;

  return {
    file,
    fileSizeBytes: file.size,
    kind: 'pdf',
    verdict,
    headline,
    summary,
    findings,
    recommendedTab: hasSelectableText ? 'redact' : 'export',
    securityStatus,
    ...(hasPasswordBypass ? { canOpenWithoutPassword: true } : {}),
    ...(verifiedProtections.length > 0 ? { verifiedProtections } : {}),
  };
}

export function buildImageReport(
  file: File,
  kind: Exclude<DetectedKind, 'pdf'>,
  bytes: Uint8Array
): LeakCheckReport {
  const findings: LeakFinding[] = [];
  let verdict: LeakVerdict = 'clean';

  if (kind === 'jpeg') {
    const exif = inspectJpegExifBytes(bytes);
    if (exif.hasGpsTag) {
      verdict = 'high-risk';
      findings.push({
        severity: 'high',
        title: LEAK_REPORT_COPY.photo.gps,
        detail:
          LEAK_REPORT_COPY.photo.gpsDetail,
      });
    } else if (exif.hasExif || exif.hasXmp || exif.hasComment || exif.appSegmentCount > 0) {
      verdict = 'warning';
      const detailParts: string[] = [];
      if (exif.hasExif) detailParts.push(LEAK_REPORT_COPY.photo.exifHeaders);
      if (exif.hasXmp) detailParts.push(LEAK_REPORT_COPY.photo.xmpPacket);
      if (exif.hasComment) detailParts.push(LEAK_REPORT_COPY.photo.comment);
      if (exif.appSegmentCount > 0) {
        detailParts.push(LEAK_REPORT_COPY.photo.segments(exif.appSegmentCount));
      }
      findings.push({
        severity: 'warn',
        title:
          exif.hasComment && !exif.hasExif && !exif.hasXmp && exif.appSegmentCount === 0
            ? LEAK_REPORT_COPY.photo.commentFound
            : LEAK_REPORT_COPY.photo.headersFound,
        detail: LEAK_REPORT_COPY.photo.headersFoundDetail(detailParts.join(', ')),
      });
    } else {
      findings.push({
        severity: 'ok',
        title: LEAK_REPORT_COPY.photo.noHeaders,
        detail: LEAK_REPORT_COPY.photo.noHeadersDetail,
      });
    }
  } else if (kind === 'png') {
    const pngMeta = inspectPngMetadataChunks(bytes);
    if (pngMeta.hasExifChunk || pngMeta.textKeys.length > 0) {
      verdict = 'warning';
      findings.push({
        severity: 'warn',
        title: LEAK_REPORT_COPY.photo.pngChunks,
        detail: [
          pngMeta.hasExifChunk ? LEAK_REPORT_COPY.photo.pngExif : '',
          pngMeta.textKeys.length > 0 ? LEAK_REPORT_COPY.photo.pngKeys(pngMeta.textKeys.join(', ')) : '',
        ]
          .filter(Boolean)
          .join(' · '),
      });
    } else {
      findings.push({
        severity: 'ok',
        title: LEAK_REPORT_COPY.photo.noPngChunks,
        detail: LEAK_REPORT_COPY.photo.noPngChunksDetail,
      });
    }
  } else {
    verdict = 'warning';
    findings.push({
      severity: 'warn',
      title: LEAK_REPORT_COPY.photo.mayContain(kind.toUpperCase()),
      detail: LEAK_REPORT_COPY.photo.mayContainDetail,
    });
  }

  const headline =
    verdict === 'high-risk'
      ? LEAK_REPORT_COPY.photo.headlineGps
      : verdict === 'warning'
        ? LEAK_REPORT_COPY.photo.headlineHeaders
        : LEAK_REPORT_COPY.photo.headlinePass;

  const summary =
    verdict === 'clean'
      ? LEAK_REPORT_COPY.photo.summaryPass
      : LEAK_REPORT_COPY.photo.summaryFix;

  const verifiedProtections: VerifiedProtectionItem[] | undefined =
    verdict === 'clean'
      ? [
          {
            method: LEAK_REPORT_COPY.methods.gps,
            detail: LEAK_REPORT_COPY.methods.gpsDetail,
          },
          {
            method: LEAK_REPORT_COPY.methods.camera,
            detail: LEAK_REPORT_COPY.methods.cameraDetail,
          },
        ]
      : undefined;

  return {
    file,
    fileSizeBytes: file.size,
    kind,
    verdict,
    headline,
    summary,
    findings,
    recommendedTab: 'export',
    securityStatus: verdict === 'clean' ? 'unencrypted-clean' : 'leaks-found',
    ...(verifiedProtections ? { verifiedProtections } : {}),
  };
}

export type PdfJsModule = typeof import('pdfjs-dist');

export function isPdfPasswordException(err: unknown): { isPassword: boolean; incorrect: boolean } {
  if (!err || typeof err !== 'object') return { isPassword: false, incorrect: false };
  const e = err as { name?: string; code?: number; message?: string };
  const isPassword =
    e.name === 'PasswordException' ||
    e.name === 'PdfPasswordRequiredError' ||
    (typeof e.message === 'string' && /password/i.test(e.message));
  const incorrect =
    e.code === 2 ||
    (typeof e.message === 'string' && /incorrect password/i.test(e.message)) ||
    (err instanceof PdfPasswordRequiredError && err.reason === 'incorrect-password');
  return { isPassword, incorrect };
}

/**
 * Inspects serialized PDF bytes in memory using pdfjs-dist without mutating or detaching caller buffers.
 */
export async function inspectPdfBytes(
  bytes: Uint8Array,
  pdfjsLoader?: () => Promise<PdfJsModule>,
  options?: {
    strictMetadata?: boolean;
    password?: string;
    probeTrivialPasswords?: boolean;
    onTrivialPasswordCracked?: (password: string) => Promise<void> | void;
  }
): Promise<PdfLeakAnalysis> {
  const pdfjs = pdfjsLoader ? await pdfjsLoader() : await import('pdfjs-dist');
  if (typeof window !== 'undefined') {
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  }

  // Copy bytes because pdfjs worker transfers underlying buffer ownership.
  const loadingTask = pdfjs.getDocument({
    data: bytes.slice(),
    ...(options?.password !== undefined ? { password: options.password } : {}),
  });

  const shouldProbeTrivial =
    Boolean(options?.probeTrivialPasswords) && options?.password === undefined;
  let trivialIdx = 0;
  let matchedTrivialPassword: string | undefined;
  let trivialProbeExhausted = false;

  if (shouldProbeTrivial) {
    loadingTask.onPassword = (updatePassword: (password: string) => void) => {
      if (trivialIdx < TRIVIAL_PDF_PASSWORDS.length) {
        const candidate = TRIVIAL_PDF_PASSWORDS[trivialIdx];
        trivialIdx += 1;
        matchedTrivialPassword = candidate;
        updatePassword(candidate);
        return;
      }
      matchedTrivialPassword = undefined;
      trivialProbeExhausted = true;
      throw new PdfPasswordRequiredError('need-password');
    };
  }

  let pdfDoc: Awaited<typeof loadingTask.promise> | null = null;
  try {
    pdfDoc = await loadingTask.promise;
    const pages: PdfPageInspection[] = [];
    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
      const pdfPage = await pdfDoc.getPage(pageNum);
      try {
        const textContent = await pdfPage.getTextContent();
        const text = textContent.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ');
        const annotations = await pdfPage.getAnnotations();
        pages.push({
          pageNumber: pageNum,
          text,
          annotationCount: annotations.length,
        });
      } finally {
        pdfPage.cleanup();
      }
    }

    let info: Record<string, unknown> | null = null;
    let hasXmpMetadata = false;
    let metadataReadError = false;
    try {
      const meta = await pdfDoc.getMetadata();
      info = (meta?.info as Record<string, unknown> | undefined) ?? null;
      hasXmpMetadata = Boolean(meta?.metadata);
    } catch (err) {
      if (options?.strictMetadata) {
        throw err instanceof Error ? err : new Error(LEAK_REPORT_COPY.errors.metadataStream);
      }
      metadataReadError = true;
    }

    const headerSecurity = inspectPdfEncryptionHeader(bytes, {
      encryptFilterName: typeof info?.EncryptFilterName === 'string' ? info.EncryptFilterName : undefined,
      isCollectionPresent: info?.IsCollectionPresent === true,
    });
    const isEncrypted = headerSecurity.isEncrypted;
    const trivialFromSubmitted =
      typeof options?.password === 'string' &&
      (TRIVIAL_PDF_PASSWORDS as readonly string[]).includes(options.password);
    const trivialPasswordCracked =
      isEncrypted && (matchedTrivialPassword !== undefined || trivialFromSubmitted);

    if (matchedTrivialPassword !== undefined) {
      await options?.onTrivialPasswordCracked?.(matchedTrivialPassword);
    }

    let hasEmptyUserPassword = false;
    if (isEncrypted) {
      if (
        (options?.password === undefined && matchedTrivialPassword === undefined) ||
        options?.password === ''
      ) {
        hasEmptyUserPassword = true;
      } else {
        // Probe with blank password to detect permissions-only / empty user password bypasses.
        const blankTask = pdfjs.getDocument({ data: bytes.slice(), password: '' });
        let blankDoc: Awaited<typeof blankTask.promise> | null = null;
        try {
          blankDoc = await blankTask.promise;
          hasEmptyUserPassword = true;
        } catch {
          hasEmptyUserPassword = false;
        } finally {
          await blankDoc?.cleanup();
          await blankTask.destroy();
        }
      }
    }

    const plaintextProbe = isEncrypted
      ? detectPlaintextPdfLeaks(bytes)
      : { hasPlaintextXmp: false, hasPlaintextTextStream: false };
    const plaintextStreamOrXmpLeak =
      plaintextProbe.hasPlaintextXmp || plaintextProbe.hasPlaintextTextStream;

    const security: PdfSecurityAssessment | undefined =
      isEncrypted || headerSecurity.strippedIncrementalEncryption
        ? {
            isEncrypted,
            ...(headerSecurity.algorithmLabel ? { algorithmLabel: headerSecurity.algorithmLabel } : {}),
            hasEmptyUserPassword,
            weakEncryption: headerSecurity.weakEncryption,
            encryptMetadataFalse: headerSecurity.encryptMetadataFalse,
            identityFilterBypass: headerSecurity.identityFilterBypass,
            ...(trivialPasswordCracked ? { trivialPasswordCracked: true } : {}),
            ...(headerSecurity.strippedIncrementalEncryption
              ? { strippedIncrementalEncryption: true }
              : {}),
            ...(plaintextStreamOrXmpLeak ? { plaintextStreamOrXmpLeak: true } : {}),
            ...(headerSecurity.encryptionObjUnresolved ? { encryptionObjUnresolved: true } : {}),
            ...(headerSecurity.encryptionV !== undefined
              ? { encryptionV: headerSecurity.encryptionV }
              : {}),
            ...(headerSecurity.encryptionR !== undefined
              ? { encryptionR: headerSecurity.encryptionR }
              : {}),
          }
        : undefined;

    return analyzePdfInspectionData(pages, info, hasXmpMetadata, metadataReadError, security);
  } catch (err) {
    if (trivialProbeExhausted) {
      throw new PdfPasswordRequiredError('need-password');
    }
    const pw = isPdfPasswordException(err);
    if (pw.isPassword) {
      throw new PdfPasswordRequiredError(pw.incorrect ? 'incorrect-password' : 'need-password');
    }
    throw err;
  } finally {
    await pdfDoc?.cleanup();
    await loadingTask.destroy();
  }
}

export async function inspectDocumentFile(
  file: File,
  options?: {
    password?: string;
    probeTrivialPasswords?: boolean;
    onTrivialPasswordCracked?: (password: string) => Promise<void> | void;
  }
): Promise<LeakCheckReport> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffMagicBytes(bytes);
  if (!kind) {
    throw new Error(LEAK_REPORT_COPY.errors.unsupported(file.name));
  }

  if (kind !== 'pdf') {
    return buildImageReport(file, kind, bytes);
  }

  const analysis = await inspectPdfBytes(bytes, undefined, {
    password: options?.password,
    probeTrivialPasswords: options?.probeTrivialPasswords ?? options?.password === undefined,
    onTrivialPasswordCracked: options?.onTrivialPasswordCracked,
  });
  return buildPdfReport(file, analysis);
}
