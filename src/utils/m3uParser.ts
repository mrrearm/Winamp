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

/** True only for real remote HTTP(S) streams — never for internal Android WebView asset URLs */
function isRealRemoteHttpUrl(rawPath: string): boolean {
  if (!/^https?:\/\//i.test(rawPath)) return false;
  if (/^https?:\/\/appassets\.androidplatform\.net\//i.test(rawPath)) return false;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/local-audio\//i.test(rawPath)) return false;
  return true;
}

export function extractBaseFileName(rawPath: string): string {
  let cleaned = rawPath.trim().replace(/^["']|["']$/g, '');
  if (/^file:\/\//i.test(cleaned)) {
    cleaned = cleaned.replace(/^file:\/+/i, '');
  }
  const withoutQuery = cleaned.split(/[?#]/)[0] || cleaned;
  // Decode percent-encoding BEFORE splitting so Android content:// URIs (e.g. primary%3AMusic%2Fsong.mp3) extract song.mp3 cleanly
  const decoded = safeDecodeUriComponent(withoutQuery);
  const parts = decoded.split(/[\\/:]/).filter(Boolean);
  const last = parts[parts.length - 1] || decoded;
  return last.trim();
}

/** Normalize a track filename or title for resilient fuzzy matching across old .m3u playlists */
export function normalizeTrackKey(input: string): string {
  let s = safeDecodeUriComponent(input).trim();
  // Strip common audio extensions
  s = s.replace(/\.(mp3|wav|ogg|flac|m4a|aac|webm|wma|opus|aiff|alac)$/i, '');
  // Normalize accents/diacritics (e.g., è -> e) and smart quotes
  s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  s = s.toLowerCase();
  // Strip generic placeholder artist prefixes
  s = s.replace(/^(artista sconosciuto|unknown artist)\s*[-–—]\s*/i, '');
  // Strip leading track numbers like "01. ", "01 - ", "12_"
  s = s.replace(/^\d{1,3}\s*[\.\-_)]\s+/, '');
  // Remove common YouTube/download tags
  s = s.replace(
    /[\(\[]\s*(official\s*(music\s*)?(video|audio|lyric\s*video|visualizer)|lyrics?|hd|hq|4k|audio|video\s*ufficiale)\s*[\)\]]/gi,
    ' '
  );
  // Remove trailing duplicate counters like "(1)", "[2]", or bare trailing " 1"
  s = s.replace(/\s*[\(\[]\d+[\)\]]\s*$/g, '');
  s = s.replace(/\s+\d\s*$/g, '');
  // Replace separators and punctuation with spaces
  s = s.replace(/[_\-–—.,;:!?'"“”‘’()\[\]{}/\\|°]+/g, ' ');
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
      const isHttpUrl = isRealRemoteHttpUrl(rawPath);
      const extinfTitle = titles.get(k) || '';
      const rawBase = extractBaseFileName(rawPath);
      const fileName =
        /^\d+$/.test(rawBase) && extinfTitle ? `${extinfTitle}.mp3` : rawBase;
      return {
        rawPath,
        fileName,
        extinfTitle,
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

    const isHttpUrl = isRealRemoteHttpUrl(line);
    const rawBase = extractBaseFileName(line);
    const fileName =
      /^\d+$/.test(rawBase) && pendingTitle ? `${pendingTitle}.mp3` : rawBase;
    entries.push({
      rawPath: line,
      fileName,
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

function tokenOverlapScore(a: string, b: string): number {
  const ta = a.split(' ').filter((w) => w.length >= 2);
  const tb = b.split(' ').filter((w) => w.length >= 2);
  if (ta.length === 0 || tb.length === 0) return 0;
  const setB = new Set(tb);
  let hits = 0;
  for (const w of ta) {
    if (setB.has(w)) hits++;
  }
  return hits / Math.min(ta.length, tb.length);
}

/** Multi-tier matcher for linking old M3U entries to locally stored MP3s */
export function findBestTrackMatch<T>(
  entry: Pick<ParsedPlaylistEntry, 'fileName' | 'extinfTitle'>,
  candidates: MatchableTrackCandidate<T>[]
): T | null {
  if (candidates.length === 0) return null;

  const entryFileLower = (entry.fileName || '').toLowerCase();
  const entryNormFile = normalizeTrackKey(entry.fileName || '');
  const entryNormTitle = entry.extinfTitle ? normalizeTrackKey(entry.extinfTitle) : '';

  // Tier 1: exact lowercase filename match
  if (entryFileLower) {
    for (const c of candidates) {
      if (c.fileName && c.fileName.toLowerCase() === entryFileLower) {
        return c.item;
      }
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

  // Tier 4: containment match (e.g., "Artist - Song" vs "Song (Official Video)")
  for (const key of targetKeys) {
    if (key.length < 3) continue;
    for (const c of candidates) {
      const candFileNorm = c.fileName ? normalizeTrackKey(c.fileName) : '';
      const candTitleNorm = normalizeTrackKey(c.title || '');
      if (
        (candFileNorm.length >= 3 && (candFileNorm.includes(key) || key.includes(candFileNorm))) ||
        (candTitleNorm.length >= 3 && (candTitleNorm.includes(key) || key.includes(candTitleNorm)))
      ) {
        return c.item;
      }
    }
  }

  // Tier 5: strong token overlap (>= 70% matching words)
  let bestItem: T | null = null;
  let bestScore = 0.69;
  for (const key of targetKeys) {
    for (const c of candidates) {
      const candFileNorm = c.fileName ? normalizeTrackKey(c.fileName) : '';
      const candArtistTitle = normalizeTrackKey(`${c.artist || ''} ${c.title || ''}`);
      const score = Math.max(
        candFileNorm ? tokenOverlapScore(key, candFileNorm) : 0,
        candArtistTitle ? tokenOverlapScore(key, candArtistTitle) : 0
      );
      if (score > bestScore) {
        bestScore = score;
        bestItem = c.item;
      }
    }
  }

  return bestItem;
}
