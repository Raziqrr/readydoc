import { leak, pass, type Attack } from '../types';

const GROUP = 'image metadata';

/** JPEG segments that only describe pixels: SOI, EOI, JFIF (APP0), ICC (APP2), tables, frame and scan headers. */
const SAFE_JPEG_MARKERS = new Set([0xd8, 0xd9, 0xe0, 0xe2, 0xdb, 0xdd, 0xc4, 0xda]);
/** Start-of-frame markers (baseline, extended, progressive, ...). */
const isJpegFrameMarker = (marker: number) => marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
const JPEG_MARKER_NAMES: Record<number, string> = { 0xe1: 'APP1 (EXIF/XMP)', 0xed: 'APP13 (IPTC)', 0xfe: 'COM (comment)', 0xeb: 'APP11', 0xee: 'APP14' };
/** PNG chunks that only describe pixels or colour. */
const SAFE_PNG_CHUNKS = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'sRGB', 'gAMA', 'cHRM', 'pHYs', 'iCCP', 'sBIT']);

function jpegSegments(bytes: Uint8Array): { markers: number[]; trailing: number } {
  const markers: number[] = [];
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) break;
    const marker = bytes[offset + 1];
    markers.push(marker);
    if (marker === 0xd9) return { markers, trailing: bytes.length - (offset + 2) };
    if (marker === 0xda) {
      // Scan data runs to the next real marker (an 0xFF not followed by 0x00 or a restart marker).
      let cursor = offset + 2 + ((bytes[offset + 2] << 8) | bytes[offset + 3]);
      while (cursor + 1 < bytes.length && !(bytes[cursor] === 0xff && bytes[cursor + 1] !== 0x00 && !(bytes[cursor + 1] >= 0xd0 && bytes[cursor + 1] <= 0xd7))) cursor += 1;
      offset = cursor;
      continue;
    }
    offset += 2 + ((bytes[offset + 2] << 8) | bytes[offset + 3]);
  }
  return { markers, trailing: 0 };
}

/** JPG and PNG exports: nothing but pixels (no EXIF/GPS, text chunks, comments or trailing data). */
const imageMetadata: Attack = {
  id: 'image.metadata',
  group: GROUP,
  applies: (a) => a.format === 'jpg' || a.format === 'png',
  async run(artifact) {
    const bytes = artifact.bytes;
    if (artifact.format === 'jpg') {
      const { markers, trailing } = jpegSegments(bytes);
      const unsafe = markers.filter((marker) => !SAFE_JPEG_MARKERS.has(marker) && !isJpegFrameMarker(marker));
      if (unsafe.length > 0) return [leak('image.metadata', `JPEG carries ${unsafe.map((m) => JPEG_MARKER_NAMES[m] ?? `0x${m.toString(16)}`).join(', ')}`)];
      if (trailing > 0) return [leak('image.metadata', `${trailing} byte(s) after the JPEG end marker`)];
      return [pass('image.metadata', 'JPEG holds only pixel and colour segments')];
    }

    const names: string[] = [];
    for (let offset = 8; offset + 8 <= bytes.length; ) {
      const length = (bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3];
      names.push(String.fromCharCode(...bytes.subarray(offset + 4, offset + 8)));
      offset += 12 + length;
    }
    const unsafe = names.filter((name) => !SAFE_PNG_CHUNKS.has(name));
    return unsafe.length > 0
      ? [leak('image.metadata', `PNG carries chunk(s): ${unsafe.join(', ')}`)]
      : [pass('image.metadata', 'PNG holds only pixel and colour chunks')];
  },
};

export const IMAGE_METADATA_ATTACKS: Attack[] = [imageMetadata];
