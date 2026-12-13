import { Track } from '../types/winamp';
import { findBestTrackMatch } from '../utils/m3uParser';

const DB_NAME = 'winamp_online_library_v1';
const DB_VERSION = 1;
const STORE_AUDIO = 'audioBlobs';
const STORE_PLAYLISTS = 'savedPlaylists';
const STORE_META = 'sessionMeta';

export interface StoredAudioRecord {
  id: string;
  blob: Blob;
  track: Omit<Track, 'url'>;
  savedAt: number;
  lastPlayedAt?: number;
}

export interface SavedPlaylistRecord {
  id: string;
  name: string;
  tracks: Omit<Track, 'url'>[];
  createdAt: number;
  updatedAt: number;
}

export interface SessionMetaRecord {
  key: 'currentSession';
  tracks: Omit<Track, 'url'>[];
  currentTrackId: string | null;
  recentTrackIds: string[];
  updatedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PLAYLISTS)) {
        db.createObjectStore(STORE_PLAYLISTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function stripBlobUrl(track: Track): Omit<Track, 'url'> {
  if (track.sourceType === 'file') {
    const { url: _ignored, ...rest } = track;
    return rest;
  }
  return { ...track };
}

export async function saveAudioBlob(track: Track, blob: Blob): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_AUDIO, 'readwrite');
      const record: StoredAudioRecord = {
        id: track.id,
        blob,
        track: stripBlobUrl(track),
        savedAt: Date.now(),
      };
      tx.objectStore(STORE_AUDIO).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Graceful degradation if IndexedDB is blocked in private mode
  }
}

export async function updateStoredAudioMeta(track: Track, updatedBlob?: Blob): Promise<void> {
  if (track.sourceType !== 'file') return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_AUDIO, 'readwrite');
      const store = tx.objectStore(STORE_AUDIO);
      const getReq = store.get(track.id);
      getReq.onsuccess = () => {
        const existing = getReq.result as StoredAudioRecord | undefined;
        if (existing) {
          store.put({
            ...existing,
            blob: updatedBlob ?? existing.blob,
            track: stripBlobUrl(track),
          });
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage errors
  }
}

export async function markAudioPlayed(trackId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_AUDIO, 'readwrite');
      const store = tx.objectStore(STORE_AUDIO);
      const getReq = store.get(trackId);
      getReq.onsuccess = () => {
        const existing = getReq.result as StoredAudioRecord | undefined;
        if (existing) {
          store.put({ ...existing, lastPlayedAt: Date.now() });
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

export async function getAllStoredAudio(): Promise<StoredAudioRecord[]> {
  try {
    const db = await openDb();
    return await new Promise<StoredAudioRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_AUDIO, 'readonly');
      const req = tx.objectStore(STORE_AUDIO).getAll();
      req.onsuccess = () => resolve((req.result as StoredAudioRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function getAudioBlobById(id: string): Promise<Blob | null> {
  try {
    const db = await openDb();
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_AUDIO, 'readonly');
      const req = tx.objectStore(STORE_AUDIO).get(id);
      req.onsuccess = () => {
        const rec = req.result as StoredAudioRecord | undefined;
        resolve(rec?.blob ?? null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteStoredAudioById(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_AUDIO, 'readwrite');
      tx.objectStore(STORE_AUDIO).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

/** Save / load a FileSystemDirectoryHandle in IndexedDB (where supported by Chrome/Edge) so future M3U loads find MP3s automatically */
export async function saveMusicDirHandle(handle: unknown): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ key: 'musicDirHandle', handle, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore if browser doesn't support storing directory handles
  }
}

export async function loadMusicDirHandle(): Promise<unknown | null> {
  try {
    const db = await openDb();
    return await new Promise<unknown | null>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('musicDirHandle');
      req.onsuccess = () => {
        const res = req.result as { handle?: unknown } | undefined;
        resolve(res?.handle ?? null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

/** Rehydrate an array of persisted track metadata into playable Track objects with live blob URLs */
export async function hydrateTracksFromDb(
  rawTracks: Omit<Track, 'url'>[],
  urlCache: Map<string, string>,
  keepUnlinked = false
): Promise<Track[]> {
  const storedRecords = await getAllStoredAudio();
  const byId = new Map<string, StoredAudioRecord>();
  const storedCandidates = storedRecords.map((rec) => {
    byId.set(rec.id, rec);
    return {
      item: rec,
      fileName: rec.track.fileName,
      artist: rec.track.artist,
      title: rec.track.title,
    };
  });

  const hydrated: Track[] = [];
  for (const item of rawTracks) {
    if (item.sourceType === 'file') {
      const rec =
        byId.get(item.id) ||
        findBestTrackMatch(
          {
            fileName: item.fileName || `${item.artist} - ${item.title}.mp3`,
            extinfTitle: `${item.artist} - ${item.title}`,
          },
          storedCandidates
        );
      if (!rec) {
        if (keepUnlinked) {
          hydrated.push({ ...item, url: undefined });
        }
        continue;
      }
      let blobUrl = urlCache.get(rec.id);
      if (!blobUrl) {
        blobUrl = URL.createObjectURL(rec.blob);
        urlCache.set(rec.id, blobUrl);
      }
      hydrated.push({
        ...item,
        ...rec.track,
        id: rec.id,
        url: blobUrl,
      });
    } else {
      hydrated.push(item as Track);
    }
  }
  return hydrated;
}

export async function saveCurrentSession(
  tracks: Track[],
  currentTrackId: string | null,
  recentTrackIds: string[]
): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      const record: SessionMetaRecord = {
        key: 'currentSession',
        tracks: tracks.map(stripBlobUrl),
        currentTrackId,
        recentTrackIds: recentTrackIds.slice(0, 30),
        updatedAt: Date.now(),
      };
      tx.objectStore(STORE_META).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

export async function loadCurrentSession(): Promise<SessionMetaRecord | null> {
  try {
    const db = await openDb();
    return await new Promise<SessionMetaRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('currentSession');
      req.onsuccess = () => resolve((req.result as SessionMetaRecord | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveNamedPlaylist(name: string, tracks: Track[]): Promise<SavedPlaylistRecord> {
  const now = Date.now();
  const record: SavedPlaylistRecord = {
    id: `pl-${now}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim(),
    tracks: tracks.map(stripBlobUrl),
    createdAt: now,
    updatedAt: now,
  };
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PLAYLISTS, 'readwrite');
      tx.objectStore(STORE_PLAYLISTS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
  return record;
}

export async function getAllSavedPlaylists(): Promise<SavedPlaylistRecord[]> {
  try {
    const db = await openDb();
    const list = await new Promise<SavedPlaylistRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PLAYLISTS, 'readonly');
      const req = tx.objectStore(STORE_PLAYLISTS).getAll();
      req.onsuccess = () => resolve((req.result as SavedPlaylistRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export async function deleteSavedPlaylist(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PLAYLISTS, 'readwrite');
      tx.objectStore(STORE_PLAYLISTS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

/** Propagate edited ID3 tags into every saved playlist that contains this track (by ID or filename) */
export async function syncTrackMetaAcrossSavedPlaylists(updated: Track): Promise<void> {
  try {
    const playlists = await getAllSavedPlaylists();
    const targetFileLower = (updated.fileName || '').toLowerCase();
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PLAYLISTS, 'readwrite');
      const store = tx.objectStore(STORE_PLAYLISTS);
      for (const pl of playlists) {
        let changed = false;
        const nextTracks = pl.tracks.map((t) => {
          const sameId = t.id === updated.id;
          const sameFile =
            Boolean(targetFileLower) &&
            Boolean(t.fileName) &&
            t.fileName!.toLowerCase() === targetFileLower;
          if (!sameId && !sameFile) return t;
          changed = true;
          return {
            ...t,
            title: updated.title,
            artist: updated.artist,
            album: updated.album,
            year: updated.year,
            genre: updated.genre,
          };
        });
        if (changed) {
          store.put({ ...pl, tracks: nextTracks, updatedAt: Date.now() });
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}
