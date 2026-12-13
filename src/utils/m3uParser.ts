export interface ParsedPlaylistEntry {
  rawPath: string;
  fileName: string;
  extinfTitle: string;
  durationSec: number;
  isHttpUrl: boolean;
}

/** Decode legacy UTF-16, Windows-1252 / ISO-8859-1, or modern UTF-8 playlist text safely */
export async function readPlaylistText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // Detect UTF-16LE / UTF-16BE BOM (often produced by older Windows tools / Notepad)
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }

  // Strip UTF-8 BOM if present
  let start = 0;
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    start = 3;
  }

  const slice = start > 0 ? bytes.subarray(start) : bytes;

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(slice);
  } catch {
    // Legacy Winamp .m3u files from Windows/old players often use Windows-1252 / Latin-1 encoding
    try {
      return new TextDecoder('windows-1252').decode(slice);
    } catch {
      return new TextDecoder('utf-8').decode(slice);
    }
  }
}

export function safeDecodeUriComponent(input: string): string {
  try {
    return decodeURIComponent(input);
  } catch {
    return input;
  }
}

export function extractBaseFileName(rawPath: string): string {
  let cleaned = rawPath.trim().replace(/^["']|["']$/g, '');
  if (/^file:\/\//i.test(cleaned)) {
    cleaned = cleaned.replace(/^file:\/+/i, '');
  }
  const withoutQuery = cleaned.split(/[?#]/)[0] || cleaned;
  const parts = withoutQuery.split(/[\\/]/);
  const last = parts[parts.length - 1] || withoutQuery;
  return safeDecodeUriComponent(last).trim();
}

/** Normalize a track filename or title for resilient fuzzy matching across old .m3u playlists */
export function normalizeTrackKey(input: string): string {
  let s = safeDecodeUriComponent(input).trim();
  // Strip common audio extensions
  s = s.replace(/\.(mp3|wav|ogg|flac|m4a|aac|webm|wma|opus|aiff|alac)$/i, '');
  // Normalize accents/diacritics (e.g., è -> e, ° -> space)
  s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  s = s.toLowerCase();
  // Remove trailing duplicate counters like "(1)", "[2]"
  s = s.replace(/\s*[\(\[]\d+[\)\]]\s*$/g, '');
  // Replace separators and punctuation with spaces
  s = s.replace(/[_\-.,;:!?'"()\[\]{}/\\|°]+/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

/** Parse both legacy & extended .m3u/.m3u8 files AND classic Winamp .pls files */
export async function parsePlaylistFile(file: File): Promise<ParsedPlaylistEntry[]> {
  const text = await readPlaylistText(file);
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const isPls =
    /\.pls$/i.test(file.name) ||
    lines.some((l) => /^\[playlist\]$/i.test(l));

  if (isPls) {
    const files = new Map<string, string>();
    const titles = new Map<string, string>();
    const lengths = new Map<string, number>();

    for (const line of lines) {
      const mFile = line.match(/^File(\d+)=(.+)$/i);
      if (mFile) {
        files.set(mFile[1], mFile[2].trim());
        continue;
      }
      const mTitle = line.match(/^Title(\d+)=(.+)$/i);
      if (mTitle) {
        titles.set(mTitle[1], mTitle[2].trim());
        continue;
      }
      const mLen = line.match(/^Length(\d+)=(-?\d+)$/i);
      if (mLen) {
        const sec = parseInt(mLen[2], 10);
        lengths.set(mLen[1], sec > 0 ? sec : 180);
      }
    }

    const keys = Array.from(files.keys()).sort((a, b) => Number(a) - Number(b));
    return keys.map((k) => {
      const rawPath = files.get(k) || '';
      const isHttpUrl = /^https?:\/\//i.test(rawPath);
      return {
        rawPath,
        fileName: extractBaseFileName(rawPath),
        extinfTitle: titles.get(k) || '',
        durationSec: lengths.get(k) || 180,
        isHttpUrl,
      };
    });
  }

  // Standard / legacy / extended M3U & M3U8 parser
  const entries: ParsedPlaylistEntry[] = [];
  let pendingTitle = '';
  let pendingDuration = 180;

  for (const line of lines) {
    if (line.startsWith('#')) {
      if (/^#EXTINF:/i.test(line)) {
        const comma = line.indexOf(',');
        const durPart = line.slice(8, comma > 0 ? comma : undefined).trim();
        const parsedDur = parseInt(durPart, 10);
        pendingDuration = Number.isFinite(parsedDur) && parsedDur > 0 ? parsedDur : 180;
        pendingTitle = comma > 0 ? line.slice(comma + 1).trim() : '';
      }
      continue;
    }

    const isHttpUrl = /^https?:\/\//i.test(line);
    entries.push({
      rawPath: line,
      fileName: extractBaseFileName(line),
      extinfTitle: pendingTitle,
      durationSec: pendingDuration,
      isHttpUrl,
    });
    pendingTitle = '';
    pendingDuration = 180;
  }

  return entries;
}

export interface MatchableTrackCandidate<T> {
  item: T;
  fileName?: string;
  artist?: string;
  title?: string;
}

/** Multi-tier matcher for linking old M3U entries to locally stored MP3s */
export function findBestTrackMatch<T>(
  entry: ParsedPlaylistEntry,
  candidates: MatchableTrackCandidate<T>[]
): T | null {
  if (candidates.length === 0) return null;

  const entryFileLower = entry.fileName.toLowerCase();
  const entryNormFile = normalizeTrackKey(entry.fileName);
  const entryNormTitle = entry.extinfTitle ? normalizeTrackKey(entry.extinfTitle) : '';

  // Tier 1: exact lowercase filename match
  for (const c of candidates) {
    if (c.fileName && c.fileName.toLowerCase() === entryFileLower) {
      return c.item;
    }
  }

  // Tier 2: normalized filename match (handles %20, accents, underscores, different extension, "(1)" suffixes)
  if (entryNormFile) {
    for (const c of candidates) {
      const candFileNorm = c.fileName ? normalizeTrackKey(c.fileName) : '';
      if (candFileNorm && candFileNorm === entryNormFile) {
        return c.item;
      }
    }
  }

  // Tier 3: match against normalized "artist title" or "title" using filename or #EXTINF metadata
  const targetKeys = [entryNormFile, entryNormTitle].filter(Boolean);
  for (const key of targetKeys) {
    for (const c of candidates) {
      const candArtistTitle = normalizeTrackKey(`${c.artist || ''} ${c.title || ''}`);
      const candTitleOnly = normalizeTrackKey(c.title || '');
      if ((candArtistTitle && candArtistTitle === key) || (candTitleOnly && candTitleOnly === key)) {
        return c.item;
      }
    }
  }

  // Tier 4: containment / strong token overlap (e.g., "Artist - Song" vs "Song (Official Video)")
  for (const key of targetKeys) {
    if (key.length < 4) continue;
    for (const c of candidates) {
      const candFileNorm = c.fileName ? normalizeTrackKey(c.fileName) : '';
      const candTitleNorm = normalizeTrackKey(c.title || '');
      if (
        (candFileNorm.length >= 4 && (candFileNorm.includes(key) || key.includes(candFileNorm))) ||
        (candTitleNorm.length >= 4 && (candTitleNorm.includes(key) || key.includes(candTitleNorm)))
      ) {
        return c.item;
      }
    }
  }

  return null;
}
