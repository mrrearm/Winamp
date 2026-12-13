export interface Id3TagFields {
  title: string;
  artist: string;
  album: string;
  year: string;
  genre: string;
}

function encodeSynchsafeInt(value: number): Uint8Array {
  return new Uint8Array([
    (value >> 21) & 0x7f,
    (value >> 14) & 0x7f,
    (value >> 7) & 0x7f,
    value & 0x7f,
  ]);
}

function decodeSynchsafeInt(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) |
    (bytes[offset + 1] << 16) |
    (bytes[offset + 2] << 8) |
    bytes[offset + 3]
  );
}

function writeUint32BE(value: number): Uint8Array {
  return new Uint8Array([
    (value >>> 24) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 8) & 0xff,
    value & 0xff,
  ]);
}

function encodeUtf16LeWithBom(text: string): Uint8Array {
  const out = new Uint8Array(2 + text.length * 2);
  out[0] = 0xff;
  out[1] = 0xfe;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out[2 + i * 2] = code & 0xff;
    out[2 + i * 2 + 1] = (code >>> 8) & 0xff;
  }
  return out;
}

function buildTextFrameV23(frameId: string, value: string): Uint8Array | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const encodedText = encodeUtf16LeWithBom(trimmed);
  // 1 byte encoding (0x01 = UTF-16 with BOM) + encoded UTF-16LE bytes
  const payloadSize = 1 + encodedText.length;
  const frame = new Uint8Array(10 + payloadSize);

  for (let i = 0; i < 4; i++) {
    frame[i] = frameId.charCodeAt(i) & 0x7f;
  }
  frame.set(writeUint32BE(payloadSize), 4);
  frame[8] = 0;
  frame[9] = 0;
  frame[10] = 0x01; // UTF-16 with BOM
  frame.set(encodedText, 11);
  return frame;
}

const REPLACED_FRAME_IDS = new Set(['TIT2', 'TPE1', 'TALB', 'TYER', 'TDRC', 'TCON']);

/**
 * Extract preserved raw frames (such as APIC album cover art, COMM, etc.) from an existing
 * standard ID3v2.3 tag so we never lose embedded cover artwork when editing text tags.
 */
function extractPreservedV23Frames(bytes: Uint8Array, tagBodyEnd: number, majorVersion: number, flags: number): Uint8Array[] {
  // Only safely copy raw frames directly when existing tag is ID3v2.3 without unsynchronisation or extended header
  if (majorVersion !== 3 || (flags & 0xc0) !== 0) return [];

  const kept: Uint8Array[] = [];
  let pos = 10;
  while (pos + 10 <= tagBodyEnd) {
    // Padding starts with 0x00
    if (bytes[pos] === 0x00) break;

    const id = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;

    const frameSize = readUint32BE(bytes, pos + 4);
    if (frameSize <= 0 || pos + 10 + frameSize > tagBodyEnd) break;

    if (!REPLACED_FRAME_IDS.has(id)) {
      kept.push(bytes.subarray(pos, pos + 10 + frameSize));
    }
    pos += 10 + frameSize;
  }
  return kept;
}

/** Find byte offset where raw MP3 audio data starts (right after any existing ID3v2 header). */
function getExistingId3v2EndOffset(bytes: Uint8Array): {
  endOffset: number;
  majorVersion: number;
  flags: number;
} {
  if (
    bytes.length >= 10 &&
    bytes[0] === 0x49 && // 'I'
    bytes[1] === 0x44 && // 'D'
    bytes[2] === 0x33    // '3'
  ) {
    const majorVersion = bytes[3];
    const flags = bytes[5];
    const tagSize = decodeSynchsafeInt(bytes, 6);
    const hasFooter = majorVersion === 4 && (flags & 0x10) !== 0;
    const totalEnd = Math.min(bytes.length, 10 + tagSize + (hasFooter ? 10 : 0));
    return { endOffset: totalEnd, majorVersion, flags };
  }
  return { endOffset: 0, majorVersion: 0, flags: 0 };
}

/**
 * Write real ID3v2.3 tags directly into an MP3 Blob without re-encoding or losing audio quality
 * (and preserving existing ID3v2.3 cover art frames such as APIC).
 */
export async function writeId3TagsToMp3Blob(blob: Blob, tags: Id3TagFields): Promise<Blob> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  const { endOffset, majorVersion, flags } = getExistingId3v2EndOffset(bytes);
  const preservedFrames =
    endOffset > 10 ? extractPreservedV23Frames(bytes, endOffset, majorVersion, flags) : [];

  const newFrames: Uint8Array[] = [];
  const addFrame = (id: string, val: string) => {
    const f = buildTextFrameV23(id, val);
    if (f) newFrames.push(f);
  };

  addFrame('TIT2', tags.title);
  addFrame('TPE1', tags.artist);
  addFrame('TALB', tags.album);
  addFrame('TYER', tags.year);
  addFrame('TCON', tags.genre);

  const allFrames = [...newFrames, ...preservedFrames];
  let framesTotalLength = 0;
  for (const f of allFrames) framesTotalLength += f.length;

  // Small 128-byte padding for fast future edits
  const paddingLength = 128;
  const bodySize = framesTotalLength + paddingLength;

  const header = new Uint8Array(10);
  header[0] = 0x49; // 'I'
  header[1] = 0x44; // 'D'
  header[2] = 0x33; // '3'
  header[3] = 0x03; // ID3v2.3
  header[4] = 0x00;
  header[5] = 0x00;
  header.set(encodeSynchsafeInt(bodySize), 6);

  const audioPayload = bytes.subarray(endOffset);
  const out = new Uint8Array(10 + bodySize + audioPayload.length);
  out.set(header, 0);

  let cursor = 10;
  for (const f of allFrames) {
    out.set(f, cursor);
    cursor += f.length;
  }
  // padding bytes are already zeroed in new Uint8Array
  out.set(audioPayload, 10 + bodySize);

  return new Blob([out], { type: blob.type || 'audio/mpeg' });
}

function decodeId3TextPayload(payload: Uint8Array): string {
  if (payload.length === 0) return '';
  const encoding = payload[0];
  const data = payload.subarray(1);
  if (data.length === 0) return '';

  try {
    if (encoding === 0x00) {
      return new TextDecoder('windows-1252').decode(data).replace(/\0+$/g, '').trim();
    }
    if (encoding === 0x01) {
      if (data.length >= 2 && data[0] === 0xfe && data[1] === 0xff) {
        return new TextDecoder('utf-16be').decode(data.subarray(2)).replace(/\0+$/g, '').trim();
      }
      if (data.length >= 2 && data[0] === 0xff && data[1] === 0xfe) {
        return new TextDecoder('utf-16le').decode(data.subarray(2)).replace(/\0+$/g, '').trim();
      }
      return new TextDecoder('utf-16le').decode(data).replace(/\0+$/g, '').trim();
    }
    if (encoding === 0x02) {
      return new TextDecoder('utf-16be').decode(data).replace(/\0+$/g, '').trim();
    }
    return new TextDecoder('utf-8').decode(data).replace(/\0+$/g, '').trim();
  } catch {
    return '';
  }
}

/** Lightweight ID3v2.3 / ID3v2.4 tag reader so uploaded MP3s show their embedded real metadata */
export async function readId3TagsFromBlob(blob: Blob): Promise<Partial<Id3TagFields> | null> {
  try {
    const headSlice = await blob.slice(0, Math.min(blob.size, 256 * 1024)).arrayBuffer();
    const bytes = new Uint8Array(headSlice);
    const { endOffset, majorVersion, flags } = getExistingId3v2EndOffset(bytes);
    if (endOffset <= 10 || (majorVersion !== 3 && majorVersion !== 4)) return null;

    let pos = 10;
    // Skip extended header if present
    if ((flags & 0x40) !== 0 && pos + 4 <= endOffset) {
      const extSize =
        majorVersion === 4 ? decodeSynchsafeInt(bytes, pos) : readUint32BE(bytes, pos) + 4;
      pos += extSize;
    }

    const limit = Math.min(endOffset, bytes.length);
    const result: Partial<Id3TagFields> = {};

    while (pos + 10 <= limit) {
      if (bytes[pos] === 0x00) break;
      const id = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
      if (!/^[A-Z0-9]{4}$/.test(id)) break;

      const frameSize =
        majorVersion === 4 ? decodeSynchsafeInt(bytes, pos + 4) : readUint32BE(bytes, pos + 4);
      if (frameSize <= 0 || pos + 10 + frameSize > limit) break;

      const payload = bytes.subarray(pos + 10, pos + 10 + frameSize);
      if (id === 'TIT2') result.title = decodeId3TextPayload(payload);
      else if (id === 'TPE1') result.artist = decodeId3TextPayload(payload);
      else if (id === 'TALB') result.album = decodeId3TextPayload(payload);
      else if (id === 'TYER' || id === 'TDRC') {
        const yr = decodeId3TextPayload(payload);
        if (yr) result.year = yr.slice(0, 4);
      } else if (id === 'TCON') {
        const g = decodeId3TextPayload(payload).replace(/^\(\d+\)/, '').trim();
        if (g) result.genre = g;
      }

      pos += 10 + frameSize;
    }

    return Object.keys(result).length > 0 ? result : null;
  } catch {
    return null;
  }
}

/** Trigger native browser download of the updated .mp3 file */
export function downloadMp3Blob(blob: Blob, fileName: string): void {
  const safeName = fileName.toLowerCase().endsWith('.mp3')
    ? fileName
    : `${fileName.replace(/\.[^/.]+$/, '') || 'traccia'}.mp3`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
