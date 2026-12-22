import { inflateSync } from 'node:zlib';
import { secretNeedles } from '../secrets';
import { leak, pass, type Attack, type Finding } from '../types';

const GROUP = 'structure & carving';

/** Most zlib start positions tried per file, so a large file cannot make the attack run forever. */
const MAX_INFLATE_ATTEMPTS = 200_000;
/** Second-byte values a zlib stream may start with after 0x78 (no/low/default/best compression). */
const ZLIB_FLAG_BYTES = new Set([0x01, 0x5e, 0x9c, 0xda]);

/** Metadata keys that identify a person, machine or tool. */
const METADATA_KEYS = ['/Author', '/Creator', '/Producer', '/Title', '/Subject', '/Keywords', '/CreationDate', '/ModDate', '/Metadata'];
/** Features that carry hidden content or behaviour. */
const ACTIVE_KEYS = ['/JavaScript', '/JS ', '/EmbeddedFile', '/AcroForm', '/Annots', '/OpenAction', '/Launch', '/XFA', '/OCProperties', '/Prev'];

function searchBuffer(label: string, haystack: Buffer, id: string): Finding[] {
  const hits = secretNeedles().filter((needle) => haystack.includes(needle.bytes));
  return hits.length > 0
    ? [leak(id, `${label} contains ${hits.map((hit) => hit.label).slice(0, 3).join(', ')}`)]
    : [pass(id, `${label}: no secret in ASCII, UTF-16, hex or base64 form`)];
}

/** Every encoding of every secret, searched across the raw file. */
const rawBytes: Attack = {
  id: 'structure.raw-bytes',
  group: GROUP,
  applies: () => true,
  run: async (artifact) => searchBuffer('raw file', Buffer.from(artifact.bytes), 'structure.raw-bytes'),
};

/** Tries to inflate a zlib stream at every plausible offset, including streams the PDF never lists. */
const inflateEverything: Attack = {
  id: 'structure.inflate-all',
  group: GROUP,
  applies: (a) => a.format === 'pdf',
  async run(artifact) {
    const file = Buffer.from(artifact.bytes);
    let attempts = 0;
    let inflated = 0;
    const secretFindings: Finding[] = [];
    for (let offset = 0; offset < file.length - 2 && attempts < MAX_INFLATE_ATTEMPTS; offset += 1) {
      if (file[offset] !== 0x78 || !ZLIB_FLAG_BYTES.has(file[offset + 1])) continue;
      attempts += 1;
      try {
        const decoded = inflateSync(file.subarray(offset), { finishFlush: 2 });
        inflated += 1;
        secretFindings.push(...searchBuffer(`stream at byte ${offset}`, decoded, 'structure.inflate-all').filter((f) => f.verdict === 'leak'));
      } catch {
        // Not a real stream: random bytes that happen to look like a zlib header.
      }
    }
    return secretFindings.length > 0
      ? secretFindings.slice(0, 3)
      : [pass('structure.inflate-all', `${inflated} stream(s) inflated from ${attempts} candidate offset(s): no secret inside`)];
  },
};

/** Text operators, fonts, metadata and active content a hardened raster export should not contain. */
const structureAudit: Attack = {
  id: 'structure.audit',
  group: GROUP,
  applies: (a) => a.format === 'pdf',
  async run(artifact) {
    const file = Buffer.from(artifact.bytes);
    const text = file.toString('latin1');
    const findings: Finding[] = [];

    const decodedStreams: string[] = [];
    for (let offset = 0; offset < file.length - 2; offset += 1) {
      if (file[offset] !== 0x78 || !ZLIB_FLAG_BYTES.has(file[offset + 1])) continue;
      try {
        decodedStreams.push(inflateSync(file.subarray(offset), { finishFlush: 2 }).toString('latin1'));
      } catch {
        // not a stream
      }
    }
    const operators = [text, ...decodedStreams].some((body) => /\bBT\b[\s\S]{0,400}\b(?:Tj|TJ)\b/.test(body));
    findings.push(operators ? leak('structure.text-operators', 'a content stream still draws text (BT/Tj)') : pass('structure.text-operators', 'no text-drawing operators in any stream'));

    findings.push(/\/Type\s*\/Font\b/.test(text) ? leak('structure.fonts', 'the file embeds a font') : pass('structure.fonts', 'no fonts embedded'));

    const metadata = METADATA_KEYS.filter((key) => text.includes(key));
    findings.push(metadata.length > 0 ? leak('structure.metadata', `identifying keys present: ${metadata.join(', ')}`) : pass('structure.metadata', 'no author, tool, title, date or XMP keys'));

    const active = ACTIVE_KEYS.filter((key) => text.includes(key));
    findings.push(active.length > 0 ? leak('structure.active-content', `hidden-content keys present: ${active.join(', ')}`) : pass('structure.active-content', 'no scripts, attachments, forms, annotations or previous revisions'));

    const eofCount = text.split('%%EOF').length - 1;
    const afterEof = text.slice(text.lastIndexOf('%%EOF') + 5).replace(/\s+/g, '');
    findings.push(eofCount > 1 || afterEof.length > 0 ? leak('structure.trailing-data', `${eofCount} %%EOF marker(s), ${afterEof.length} byte(s) after the last`) : pass('structure.trailing-data', 'single revision, nothing after the end marker'));

    const secondPdf = text.indexOf('%PDF-', 5) >= 0;
    const archive = file.includes(Buffer.from('PK\u0003\u0004', 'latin1'));
    findings.push(secondPdf || archive ? leak('structure.carving', 'an embedded PDF or ZIP signature was found inside the file') : pass('structure.carving', 'no embedded PDF or ZIP signatures'));
    return findings;
  },
};

export const STRUCTURE_ATTACKS: Attack[] = [rawBytes, inflateEverything, structureAudit];
