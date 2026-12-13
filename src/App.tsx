import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WinampAudioEngine } from './audio/WinampAudioEngine';
import { getDemoTrackBlobUrl, INITIAL_DEMO_TRACKS, prewarmDemoTrack } from './audio/demoTracks';
import {
  AboutModal,
  AddUrlModal,
  ExportM3uModal,
  SavedPlaylistsModal,
  TrackInfoModal,
} from './components/Modals';
import { SkinGalleryPanel } from './components/SkinGalleryPanel';
import { EqualizerWindow } from './components/winamp/EqualizerWindow';
import { MainWindow } from './components/winamp/MainWindow';
import { PlaylistWindow } from './components/winamp/PlaylistWindow';
import { VisualizerWindow } from './components/winamp/VisualizerWindow';
import { DEFAULT_EQ_PRESETS } from './data/eqPresets';
import { DESKTOP_BACKDROPS, WINAMP_SKINS } from './data/skins';
import {
  deleteSavedPlaylist,
  deleteStoredAudioById,
  getAllSavedPlaylists,
  getAllStoredAudio,
  getAudioBlobById,
  hydrateTracksFromDb,
  loadCurrentSession,
  loadMusicDirHandle,
  markAudioPlayed,
  saveAudioBlob,
  saveCurrentSession,
  saveMusicDirHandle,
  SavedPlaylistRecord,
  saveNamedPlaylist,
  StoredAudioRecord,
  syncTrackMetaAcrossSavedPlaylists,
  updateStoredAudioMeta,
} from './storage/audioDb';
import { EqPreset, Track, VisualizerMode, WindowId, WindowPosition } from './types/winamp';
import { downloadMp3Blob, readId3TagsFromBlob, writeId3TagsToMp3Blob } from './utils/id3Writer';
import { findBestTrackMatch, parsePlaylistFile } from './utils/m3uParser';
import { Menu, Upload, X } from 'lucide-react';

const STORAGE_KEY = 'winamp_online_prefs_v2';

interface SavedPrefs {
  skinId: string;
  backdropId: string;
  scale: number;
  volume: number;
  balance: number;
  shuffle: boolean;
  repeat: boolean;
  eqEnabled: boolean;
  autoEq: boolean;
  preamp: number;
  bands: number[];
  activePresetId: string;
  customPresets: EqPreset[];
}

function loadPrefs(): Partial<SavedPrefs> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<SavedPrefs>;
  } catch {
    return {};
  }
}

function parseFilenameToTrackMeta(fileName: string): { artist: string; title: string } {
  const withoutExt = fileName.replace(/\.[^/.]+$/, '').replace(/_/g, ' ').trim();
  const dashIdx = withoutExt.indexOf(' - ');
  if (dashIdx > 0) {
    return {
      artist: withoutExt.slice(0, dashIdx).trim(),
      title: withoutExt.slice(dashIdx + 3).trim(),
    };
  }
  return { artist: 'Artista Sconosciuto', title: withoutExt || 'Traccia Audio' };
}

function readAudioFileDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const el = new Audio();
    el.preload = 'metadata';
    const done = (val: number) => {
      el.src = '';
      resolve(Number.isFinite(val) && val > 0 ? Math.round(val) : 180);
    };
    el.onloadedmetadata = () => done(el.duration);
    el.onerror = () => done(180);
    el.src = url;
  });
}

interface FsDirectoryHandleLike {
  queryPermission?: (opts: { mode: 'read' }) => Promise<string>;
  requestPermission?: (opts: { mode: 'read' }) => Promise<string>;
  values?: () => AsyncIterable<{
    kind: 'file' | 'directory';
    name: string;
    getFile?: () => Promise<File>;
    values?: () => AsyncIterable<unknown>;
  }>;
}

async function scanDirectoryHandleForAudio(
  dirHandle: FsDirectoryHandleLike,
  requestPermission = false,
  depth = 0
): Promise<File[]> {
  if (!dirHandle?.values || depth > 4) return [];
  try {
    if (depth === 0 && dirHandle.queryPermission) {
      let perm = await dirHandle.queryPermission({ mode: 'read' });
      if (perm !== 'granted' && requestPermission && dirHandle.requestPermission) {
        perm = await dirHandle.requestPermission({ mode: 'read' });
      }
      if (perm !== 'granted') return [];
    }
    const collected: File[] = [];
    for await (const entry of dirHandle.values()) {
      if (entry.kind === 'file' && entry.getFile) {
        if (/\.(mp3|wav|ogg|flac|m4a|aac|webm)$/i.test(entry.name)) {
          collected.push(await entry.getFile());
        }
      } else if (entry.kind === 'directory' && depth < 4) {
        const sub = await scanDirectoryHandleForAudio(
          entry as unknown as FsDirectoryHandleLike,
          false,
          depth + 1
        );
        collected.push(...sub);
      }
    }
    return collected;
  } catch {
    return [];
  }
}

/** Iconic Winamp Lightning Bolt Brand Emblem for the top header */
const WinampHeaderLogo: React.FC = () => (
  <span
    aria-hidden="true"
    className="w-7 h-7 rounded-md flex items-center justify-center shrink-0 border border-amber-500/40 bg-gradient-to-b from-slate-800 to-slate-950 shadow-inner"
  >
    <svg width="16" height="18" viewBox="0 0 16 18" fill="none">
      <path
        d="M9.5 1L2 10H7.5L5.5 17L14 7.5H8.5L9.5 1Z"
        fill="url(#header-winamp-bolt)"
        stroke="#451a03"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      <defs>
        <linearGradient id="header-winamp-bolt" x1="2" y1="1" x2="14" y2="17" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fde047" />
          <stop offset="0.55" stopColor="#f97316" />
          <stop offset="1" stopColor="#ea580c" />
        </linearGradient>
      </defs>
    </svg>
  </span>
);

export default function App() {
  const initialPrefs = useMemo(() => loadPrefs(), []);
  const initialScreenshotPreset = DEFAULT_EQ_PRESETS[1];

  // Viewport & stage tracking for responsive mobile full-screen adaptation
  const mainRef = useRef<HTMLElement | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const [viewportHeight, setViewportHeight] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerHeight : 800
  );
  const [mainSize, setMainSize] = useState<{ width: number; height: number }>({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? Math.max(300, window.innerHeight - 48) : 744,
  });

  useEffect(() => {
    const onResize = () => {
      setViewportWidth(window.innerWidth);
      setViewportHeight(window.innerHeight);
    };
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, []);

  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    const syncSize = () => {
      setMainSize({ width: el.clientWidth, height: el.clientHeight });
    };
    syncSize();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(syncSize);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, []);

  const isMobile = viewportWidth < 768;

  // Skin & desktop customization
  const [skinId, setSkinId] = useState<string>(initialPrefs.skinId ?? 'winamp-classic-98');
  const [backdropId, setBackdropId] = useState<string>(initialPrefs.backdropId ?? 'studio-slate');
  const [playerScale, setPlayerScale] = useState<number>(() => {
    if (initialPrefs.scale) return initialPrefs.scale;
    if (typeof window !== 'undefined' && window.innerWidth < 640) return 1.35;
    if (typeof window !== 'undefined' && window.innerWidth < 1200) return 1.35;
    return 1.5;
  });
  const [showSkinPanel, setShowSkinPanel] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  // On mobile, auto-fit Winamp cleanly to the full phone width with minimal side breathing room and zero horizontal overflow
  const effectiveScale = useMemo(() => {
    if (!isMobile) return playerScale;
    const availW = Math.max(260, mainSize.width || viewportWidth);
    const fitScale = Math.floor(((availW - 8) / 275) * 100) / 100;
    return Math.max(0.95, Math.min(2.2, fitScale));
  }, [isMobile, playerScale, mainSize.width, viewportWidth]);

  // Audio playback & IndexedDB library state
  const [tracks, setTracks] = useState<Track[]>(INITIAL_DEMO_TRACKS);
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(INITIAL_DEMO_TRACKS[0].id);
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([INITIAL_DEMO_TRACKS[0].id]);
  const [recentTrackIds, setRecentTrackIds] = useState<string[]>([]);
  const [savedPlaylists, setSavedPlaylists] = useState<SavedPlaylistRecord[]>([]);
  const [storedAudioFiles, setStoredAudioFiles] = useState<StoredAudioRecord[]>([]);
  const [sessionHydrated, setSessionHydrated] = useState<boolean>(false);

  const [playState, setPlayState] = useState<'playing' | 'paused' | 'stopped'>('stopped');
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(INITIAL_DEMO_TRACKS[0].duration);
  const [volume, setVolume] = useState<number>(initialPrefs.volume ?? 0.78);
  const [balance, setBalance] = useState<number>(initialPrefs.balance ?? 0);
  const [shuffle, setShuffle] = useState<boolean>(initialPrefs.shuffle ?? false);
  const [repeat, setRepeat] = useState<boolean>(initialPrefs.repeat ?? true);
  const [visualizerMode, setVisualizerMode] = useState<VisualizerMode>('spectrum');
  const [tickerOverride, setTickerOverride] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Equalizer state
  const [eqEnabled, setEqEnabled] = useState<boolean>(initialPrefs.eqEnabled ?? true);
  const [autoEq, setAutoEq] = useState<boolean>(initialPrefs.autoEq ?? false);
  const [preamp, setPreamp] = useState<number>(initialPrefs.preamp ?? initialScreenshotPreset.preamp);
  const [eqBands, setEqBands] = useState<number[]>(initialPrefs.bands ?? [...initialScreenshotPreset.bands]);
  const [activePresetId, setActivePresetId] = useState<string>(
    initialPrefs.activePresetId ?? initialScreenshotPreset.id
  );
  const [customPresets, setCustomPresets] = useState<EqPreset[]>(initialPrefs.customPresets ?? []);

  // Windows visibility, shading, resizing & positions (in 1x Winamp pixels)
  const [showEq, setShowEq] = useState<boolean>(true);
  const [showPl, setShowPl] = useState<boolean>(true);
  const [showVis, setShowVis] = useState<boolean>(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState<boolean>(false);
  const [shaded, setShaded] = useState<{ main: boolean; eq: boolean; pl: boolean }>({
    main: false,
    eq: false,
    pl: false,
  });
  const [plHeight, setPlHeight] = useState<number>(154);
  const [mobilePlHeightOverride, setMobilePlHeightOverride] = useState<number | null>(null);
  const [positions, setPositions] = useState<Record<WindowId, WindowPosition>>({
    main: { x: 0, y: 0 },
    eq: { x: 0, y: 116 },
    pl: { x: 0, y: 232 },
    vis: { x: 282, y: 0 },
  });
  const [zOrder, setZOrder] = useState<WindowId[]>(['main', 'eq', 'pl', 'vis']);

  // Modals
  const [trackInfoTargetId, setTrackInfoTargetId] = useState<string | null>(null);
  const [showAddUrlModal, setShowAddUrlModal] = useState<boolean>(false);
  const [showAboutModal, setShowAboutModal] = useState<boolean>(false);
  const [showSavedPlaylistsModal, setShowSavedPlaylistsModal] = useState<boolean>(false);
  const [exportM3uContent, setExportM3uContent] = useState<string | null>(null);
  const [dismissedLinkBar, setDismissedLinkBar] = useState<boolean>(false);
  const [desktopDragActive, setDesktopDragActive] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const m3uPickerInputRef = useRef<HTMLInputElement | null>(null);
  const engineRef = useRef<WinampAudioEngine | null>(null);
  const blobUrlCacheRef = useRef<Map<string, string>>(new Map());
  const tracksRef = useRef<Track[]>(tracks);
  const currentTrackIdRef = useRef<string | null>(currentTrackId);
  const shuffleRef = useRef<boolean>(shuffle);
  const repeatRef = useRef<boolean>(repeat);
  const playedInShuffleRef = useRef<Set<string>>(new Set());
  const onEndedHandlerRef = useRef<() => void>(() => {});
  const handleImportM3uRef = useRef<((file: File) => Promise<void>) | null>(null);

  tracksRef.current = tracks;
  currentTrackIdRef.current = currentTrackId;
  shuffleRef.current = shuffle;
  repeatRef.current = repeat;

  const skin = useMemo(
    () => WINAMP_SKINS.find((s) => s.id === skinId) ?? WINAMP_SKINS[0],
    [skinId]
  );

  const backdrop = useMemo(
    () => DESKTOP_BACKDROPS.find((b) => b.id === backdropId) ?? DESKTOP_BACKDROPS[0],
    [backdropId]
  );

  const allPresets = useMemo(
    () => [...DEFAULT_EQ_PRESETS, ...customPresets],
    [customPresets]
  );

  const currentTrackIndex = useMemo(
    () => tracks.findIndex((t) => t.id === currentTrackId),
    [tracks, currentTrackId]
  );
  const currentTrack = currentTrackIndex >= 0 ? tracks[currentTrackIndex] : tracks[0] ?? null;
  const unlinkedTracksCount = useMemo(
    () => tracks.filter((t) => t.sourceType === 'file' && !t.url).length,
    [tracks]
  );

  const flashToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 2800);
  }, []);

  // Refresh saved playlists & stored MP3 library from IndexedDB
  const refreshLibraryFromDb = useCallback(async () => {
    const [pls, audioRecs] = await Promise.all([getAllSavedPlaylists(), getAllStoredAudio()]);
    setSavedPlaylists(pls);
    setStoredAudioFiles(audioRecs);
  }, []);

  // On mount: hydrate persisted session (real uploaded MP3s + last playlist + listening history!)
  useEffect(() => {
    let active = true;
    (async () => {
      const [session, pls, audioRecs] = await Promise.all([
        loadCurrentSession(),
        getAllSavedPlaylists(),
        getAllStoredAudio(),
      ]);
      if (!active) return;

      setSavedPlaylists(pls);
      setStoredAudioFiles(audioRecs);

      if (session && session.tracks.length > 0) {
        const hydrated = await hydrateTracksFromDb(session.tracks, blobUrlCacheRef.current);
        if (!active) return;
        if (hydrated.length > 0) {
          setTracks(hydrated);
          const restoredId =
            session.currentTrackId && hydrated.some((t) => t.id === session.currentTrackId)
              ? session.currentTrackId
              : hydrated[0].id;
          setCurrentTrackId(restoredId);
          setSelectedTrackIds([restoredId]);
          const found = hydrated.find((t) => t.id === restoredId);
          if (found) setDuration(found.duration);
          setRecentTrackIds(session.recentTrackIds ?? []);
        }
      }
      setSessionHydrated(true);

      // Quietly pre-warm the first two demo tracks right after startup so Play is 0ms instant
      window.setTimeout(() => {
        prewarmDemoTrack(INITIAL_DEMO_TRACKS[0]?.demoKey, INITIAL_DEMO_TRACKS[0]?.duration);
        prewarmDemoTrack(INITIAL_DEMO_TRACKS[1]?.demoKey, INITIAL_DEMO_TRACKS[1]?.duration);
      }, 180);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Automatically save current playlist & listening session to IndexedDB whenever it changes
  useEffect(() => {
    if (!sessionHydrated) return;
    void saveCurrentSession(tracks, currentTrackId, recentTrackIds);
  }, [tracks, currentTrackId, recentTrackIds, sessionHydrated]);

  // Persist lightweight UI preferences in localStorage
  useEffect(() => {
    const payload: SavedPrefs = {
      skinId,
      backdropId,
      scale: playerScale,
      volume,
      balance,
      shuffle,
      repeat,
      eqEnabled,
      autoEq,
      preamp,
      bands: eqBands,
      activePresetId,
      customPresets,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [
    skinId,
    backdropId,
    playerScale,
    volume,
    balance,
    shuffle,
    repeat,
    eqEnabled,
    autoEq,
    preamp,
    eqBands,
    activePresetId,
    customPresets,
  ]);

  // Keep Visualizer stacked neatly below Playlist on mobile so it never goes off-screen
  useEffect(() => {
    if (showVis && isMobile) {
      const mainH = shaded.main ? 16 : 116;
      const eqH = showEq ? (shaded.eq ? 16 : 116) : 0;
      const plH = showPl ? (shaded.pl ? 16 : plHeight) : 0;
      setPositions((prev) => ({
        ...prev,
        vis: { x: prev.main.x, y: prev.main.y + mainH + eqH + plH },
      }));
    }
  }, [showVis, isMobile, shaded.main, shaded.eq, shaded.pl, showEq, showPl, plHeight]);

  // Play a specific track ID (rehydrating demo WAV or IndexedDB MP3 if needed)
  const playTrackById = useCallback(
    async (id: string, fromUser = true) => {
      const target = tracksRef.current.find((t) => t.id === id);
      if (!target || !engineRef.current) return;

      // Update ref synchronously so back-to-back Next / Shuffle / Ended events never read stale track ID
      currentTrackIdRef.current = target.id;
      playedInShuffleRef.current.add(target.id);
      setCurrentTrackId(target.id);
      setSelectedTrackIds([target.id]);
      setCurrentTime(0);
      setDuration(target.duration);
      setRecentTrackIds((prev) => [target.id, ...prev.filter((x) => x !== target.id)].slice(0, 30));

      if (target.sourceType === 'file') {
        void markAudioPlayed(target.id).then(() => refreshLibraryFromDb());
      }

      if (autoEq) {
        const g = target.genre.toLowerCase();
        const match =
          g.includes('rock') || g.includes('industrial')
            ? DEFAULT_EQ_PRESETS.find((p) => p.id === 'rock')
            : g.includes('trance') || g.includes('beat') || g.includes('electro')
              ? DEFAULT_EQ_PRESETS.find((p) => p.id === 'techno')
              : DEFAULT_EQ_PRESETS.find((p) => p.id === 'pop');
        if (match) {
          setPreamp(match.preamp);
          setEqBands([...match.bands]);
          setActivePresetId(match.id);
          engineRef.current.setAllEqBands(match.preamp, match.bands);
        }
      }

      try {
        let playUrl = target.url;
        if (target.sourceType === 'demo' && target.demoKey) {
          playUrl = await getDemoTrackBlobUrl(target.demoKey, target.duration);
        } else if (target.sourceType === 'file') {
          const cachedUrl = blobUrlCacheRef.current.get(target.id);
          if (cachedUrl) {
            playUrl = cachedUrl;
          } else if (!playUrl) {
            const blob = await getAudioBlobById(target.id);
            if (blob) {
              playUrl = URL.createObjectURL(blob);
              blobUrlCacheRef.current.set(target.id, playUrl);
            }
          }
        }
        if (playUrl) {
          await engineRef.current.loadAndPlay(playUrl, target.sourceType === 'url');
        } else if (target.sourceType === 'file') {
          setDismissedLinkBar(false);
          if (fromUser) {
            flashToast('Seleziona gli MP3 dal dispositivo per riprodurre questo brano');
            fileInputRef.current?.click();
          }
          return;
        }

        // Pre-warm the next demo track in the playlist so transitions are completely instant
        const idx = tracksRef.current.findIndex((t) => t.id === target.id);
        const nextTrack = idx >= 0 ? tracksRef.current[(idx + 1) % tracksRef.current.length] : null;
        if (nextTrack?.sourceType === 'demo' && nextTrack.demoKey) {
          prewarmDemoTrack(nextTrack.demoKey, nextTrack.duration);
        }
      } catch {
        flashToast('Impossibile riprodurre la traccia selezionata.');
      }
    },
    [autoEq, flashToast, refreshLibraryFromDb]
  );

  const playNextTrack = useCallback(
    (autoAdvance = false) => {
      const fullList = tracksRef.current;
      if (fullList.length === 0) return;

      const playable = fullList.filter((t) => t.sourceType !== 'file' || Boolean(t.url));
      const list = playable.length > 0 ? playable : fullList;
      const idx = list.findIndex((t) => t.id === currentTrackIdRef.current);

      if (shuffleRef.current) {
        if (list.length === 1) {
          if (repeatRef.current || !autoAdvance) {
            void playTrackById(list[0].id, !autoAdvance);
          } else {
            engineRef.current?.stop();
          }
          return;
        }

        // Pick from tracks not yet played in this shuffle cycle
        const currentId = currentTrackIdRef.current;
        if (currentId) playedInShuffleRef.current.add(currentId);
        let unplayed = list.filter((t) => !playedInShuffleRef.current.has(t.id));

        if (unplayed.length === 0) {
          if (!repeatRef.current && autoAdvance) {
            playedInShuffleRef.current.clear();
            engineRef.current?.stop();
            return;
          }
          // Start a fresh shuffle cycle avoiding immediate repeat of the track that just finished
          playedInShuffleRef.current.clear();
          unplayed = list.filter((t) => t.id !== currentId);
          if (unplayed.length === 0) unplayed = list;
        }

        const chosen = unplayed[Math.floor(Math.random() * unplayed.length)];
        void playTrackById(chosen.id, !autoAdvance);
        return;
      }

      const nextIdx = idx + 1;
      if (nextIdx < list.length) {
        void playTrackById(list[nextIdx].id, !autoAdvance);
      } else if (repeatRef.current || !autoAdvance) {
        void playTrackById(list[0].id, !autoAdvance);
      } else {
        engineRef.current?.stop();
      }
    },
    [playTrackById]
  );

  const playPrevTrack = useCallback(() => {
    const list = tracksRef.current;
    if (list.length === 0) return;
    const idx = list.findIndex((t) => t.id === currentTrackIdRef.current);
    const prevIdx = idx <= 0 ? list.length - 1 : idx - 1;
    void playTrackById(list[prevIdx].id);
  }, [playTrackById]);

  // Always keep onEnded pointing to the freshest playNextTrack closure
  onEndedHandlerRef.current = () => playNextTrack(true);

  const handleToggleShuffle = useCallback(() => {
    setShuffle((prev) => {
      const next = !prev;
      shuffleRef.current = next;
      playedInShuffleRef.current.clear();
      if (currentTrackIdRef.current) {
        playedInShuffleRef.current.add(currentTrackIdRef.current);
      }
      setTickerOverride(next ? 'SHUFFLE: ON' : 'SHUFFLE: OFF');
      window.setTimeout(() => setTickerOverride(null), 900);
      flashToast(next ? 'Riproduzione casuale (Shuffle) attivata' : 'Riproduzione casuale disattivata');
      return next;
    });
  }, [flashToast]);

  const handleToggleRepeat = useCallback(() => {
    setRepeat((prev) => {
      const next = !prev;
      repeatRef.current = next;
      setTickerOverride(next ? 'REPEAT: ON' : 'REPEAT: OFF');
      window.setTimeout(() => setTickerOverride(null), 900);
      flashToast(next ? 'Ripeti playlist (Repeat) attivato' : 'Ripeti playlist disattivato');
      return next;
    });
  }, [flashToast]);

  // Initialize singleton Web Audio Engine once
  useEffect(() => {
    const engine = new WinampAudioEngine({
      onTimeUpdate: (curr, dur) => {
        setCurrentTime(curr);
        if (dur > 0) setDuration(dur);
      },
      onEnded: () => {
        onEndedHandlerRef.current();
      },
      onPlayStateChange: (state) => {
        setPlayState(state);
      },
      onError: (msg) => {
        flashToast(msg);
      },
    });

    engine.setVolume(volume);
    engine.setBalance(balance);
    engine.setEqEnabled(eqEnabled);
    engine.setAllEqBands(preamp, eqBands);
    engineRef.current = engine;

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setVolume(volume);
  }, [volume]);

  useEffect(() => {
    engineRef.current?.setBalance(balance);
  }, [balance]);

  useEffect(() => {
    engineRef.current?.setEqEnabled(eqEnabled);
  }, [eqEnabled]);

  useEffect(() => {
    engineRef.current?.setPreamp(preamp);
  }, [preamp]);

  const handleBandChange = useCallback((index: number, db: number) => {
    setEqBands((prev) => {
      const next = [...prev];
      next[index] = db;
      return next;
    });
    setActivePresetId('custom');
    engineRef.current?.setEqBand(index, db);
  }, []);

  const handlePlay = useCallback(() => {
    if (playState === 'paused') {
      void engineRef.current?.play();
      return;
    }
    if (currentTrack) {
      void playTrackById(currentTrack.id);
    }
  }, [currentTrack, playState, playTrackById]);

  const handlePause = useCallback(() => {
    engineRef.current?.pause();
  }, []);

  const handleStop = useCallback(() => {
    engineRef.current?.stop();
  }, []);

  const handleSeek = useCallback((sec: number) => {
    engineRef.current?.seek(sec);
  }, []);

  // Sync Media Session API (lock-screen controls) + Android Native Foreground Media Service Bridge
  useEffect(() => {
    const isAndroidApp =
      typeof window !== 'undefined' &&
      Boolean((window as unknown as { AndroidWinamp?: unknown }).AndroidWinamp);
    const title = currentTrack?.title ?? (isAndroidApp ? 'Winamp' : 'Winamp Online');
    const artist = currentTrack?.artist ?? 'Nullsoft Classic';
    const album = currentTrack?.album ?? 'Winamp Playlist';

    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title,
          artist,
          album,
          artwork: [
            { src: '/winamp-icon.png', sizes: '512x512', type: 'image/png' },
            { src: '/winamp-icon.svg', sizes: 'any', type: 'image/svg+xml' },
          ],
        });
        navigator.mediaSession.playbackState =
          playState === 'playing' ? 'playing' : playState === 'paused' ? 'paused' : 'none';
      } catch {
        // Ignore unsupported browser environments
      }
    }

    const androidBridge = (
      window as unknown as {
        AndroidWinamp?: {
          updatePlaybackState?: (isPlaying: boolean, t: string, a: string, al: string) => void;
        };
      }
    ).AndroidWinamp;

    if (androidBridge?.updatePlaybackState) {
      try {
        androidBridge.updatePlaybackState(playState === 'playing', title, artist, album);
      } catch {
        // Ignore bridge errors
      }
    }
  }, [playState, currentTrack]);

  // Register MediaSession & Android lock-screen notification action handlers
  useEffect(() => {
    if ('mediaSession' in navigator) {
      const safeSet = (action: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
        try {
          navigator.mediaSession.setActionHandler(action, fn);
        } catch {
          // Action not supported
        }
      };
      safeSet('play', () => handlePlay());
      safeSet('pause', () => handlePause());
      safeSet('stop', () => handleStop());
      safeSet('previoustrack', () => playPrevTrack());
      safeSet('nexttrack', () => playNextTrack(false));
      safeSet('seekto', (details) => {
        if (typeof details.seekTime === 'number') handleSeek(details.seekTime);
      });
    }

    const win = window as unknown as {
      __winampAndroidControl?: (action: string) => void;
      __winampTagWriteResult?: (ok: boolean, message: string) => void;
    };
    win.__winampAndroidControl = (action: string) => {
      if (action === 'play') handlePlay();
      else if (action === 'pause') handlePause();
      else if (action === 'toggle') {
        if (playState === 'playing') handlePause();
        else handlePlay();
      } else if (action === 'stop') handleStop();
      else if (action === 'next') playNextTrack(false);
      else if (action === 'prev') playPrevTrack();
    };
    win.__winampTagWriteResult = (_ok: boolean, message: string) => {
      if (message) flashToast(message);
    };

    return () => {
      delete win.__winampAndroidControl;
      delete win.__winampTagWriteResult;
    };
  }, [handlePlay, handlePause, handleStop, handleSeek, playNextTrack, playPrevTrack, playState, flashToast]);

  // Import local audio files (& optional .m3u/.m3u8/.pls playlists) and save MP3s persistently in IndexedDB
  const handleAddAudioFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const allFiles = Array.from(fileList);
      const playlistFiles = allFiles.filter(
        (f) =>
          /\.(m3u8?|pls)(\.txt)?$/i.test(f.name) ||
          f.type === 'audio/x-mpegurl' ||
          f.type === 'application/vnd.apple.mpegurl' ||
          f.type === 'audio/mpegurl' ||
          f.type === 'audio/x-scpls'
      );
      const audioFiles = allFiles.filter(
        (f) =>
          !playlistFiles.includes(f) &&
          (f.type.startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a|aac|webm)$/i.test(f.name))
      );

      if (audioFiles.length === 0 && playlistFiles.length === 0) {
        flashToast('Nessun file audio o playlist supportato (.mp3, .wav, .ogg, .flac, .m4a, .m3u).');
        return;
      }

      const unlinkedExisting = tracksRef.current.filter((t) => t.sourceType === 'file' && !t.url);
      const newTracks: Track[] = [];
      for (const file of audioFiles) {
        const blobUrl = URL.createObjectURL(file);
        const dur = await readAudioFileDuration(blobUrl);
        const fallbackMeta = parseFilenameToTrackMeta(file.name);
        const embeddedTags =
          /\.mp3$/i.test(file.name) || file.type === 'audio/mpeg'
            ? await readId3TagsFromBlob(file)
            : null;
        const id = `file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        blobUrlCacheRef.current.set(id, blobUrl);

        const track: Track = {
          id,
          artist: embeddedTags?.artist || fallbackMeta.artist,
          title: embeddedTags?.title || fallbackMeta.title,
          album: embeddedTags?.album || 'MP3 Salvati',
          year: embeddedTags?.year || String(new Date().getFullYear()),
          genre: embeddedTags?.genre || 'Audio Locale',
          duration: dur,
          bitrate: 192,
          sampleRate: 44,
          channels: 'STEREO',
          sourceType: 'file',
          url: blobUrl,
          fileName: file.name,
        };
        await saveAudioBlob(track, file);
        newTracks.push(track);
      }

      // If a playlist file was selected alongside MP3s, import it right away after saving the MP3s
      if (playlistFiles.length > 0 && handleImportM3uRef.current) {
        await refreshLibraryFromDb();
        await handleImportM3uRef.current(playlistFiles[0]);
        return;
      }

      if (newTracks.length > 0) {
        // If current playlist has unlinked .M3U tracks, link matching MP3s directly into their exact slots!
        if (unlinkedExisting.length > 0) {
          const candidates = newTracks.map((t) => ({
            item: t,
            fileName: t.fileName,
            artist: t.artist,
            title: t.title,
          }));
          const usedTrackIds = new Set<string>();
          let linkedCount = 0;
          let firstLinkedId: string | null = null;

          const updatedList = tracksRef.current.map((existing) => {
            if (existing.sourceType !== 'file' || existing.url) return existing;
            const matched = findBestTrackMatch(
              {
                fileName: existing.fileName || `${existing.artist} - ${existing.title}.mp3`,
                extinfTitle: `${existing.artist} - ${existing.title}`,
              },
              candidates
            );
            if (!matched) return existing;
            usedTrackIds.add(matched.id);
            linkedCount++;
            if (!firstLinkedId) firstLinkedId = matched.id;
            return {
              ...matched,
            };
          });

          if (linkedCount > 0) {
            const extras = newTracks.filter((t) => !usedTrackIds.has(t.id));
            const merged = [...updatedList, ...extras];
            setTracks(merged);
            await refreshLibraryFromDb();
            flashToast(
              linkedCount === 1
                ? 'Collegato 1 brano alla playlist .M3U'
                : `Collegati ${linkedCount} brani alla playlist .M3U`
            );
            const currStillUnlinked = merged.find((t) => t.id === currentTrackIdRef.current && !t.url);
            if ((playState === 'stopped' || currStillUnlinked) && firstLinkedId) {
              const targetId = firstLinkedId;
              setTimeout(() => void playTrackById(targetId), 60);
            }
            return;
          }
        }

        setTracks((prev) => [...prev, ...newTracks]);
        await refreshLibraryFromDb();
      }

      flashToast(
        newTracks.length === 1
          ? `Salvato e aggiunto: ${newTracks[0].title}`
          : `Salvati ${newTracks.length} MP3 nella libreria`
      );
      if (playState === 'stopped' && newTracks[0]) {
        setTimeout(() => void playTrackById(newTracks[0].id), 60);
      }
    },
    [flashToast, playState, playTrackById, refreshLibraryFromDb]
  );

  // Save named playlist (persisting all real uploaded MP3 references!)
  const handleSaveNamedPlaylist = useCallback(
    async (name: string) => {
      if (tracks.length === 0) return;
      await saveNamedPlaylist(name, tracks);
      await refreshLibraryFromDb();
      flashToast(`Playlist “${name}” salvata con ${tracks.length} brani`);
    },
    [tracks, refreshLibraryFromDb, flashToast]
  );

  // Load a saved playlist & rehydrate all real MP3 blobs from IndexedDB
  const handleLoadSavedPlaylist = useCallback(
    async (playlist: SavedPlaylistRecord) => {
      const hydrated = await hydrateTracksFromDb(playlist.tracks, blobUrlCacheRef.current, true);
      if (hydrated.length === 0) {
        flashToast('Questa playlist è vuota.');
        return;
      }
      setTracks(hydrated);
      const firstPlayable = hydrated.find((t) => t.sourceType !== 'file' || Boolean(t.url)) ?? hydrated[0];
      currentTrackIdRef.current = firstPlayable.id;
      setCurrentTrackId(firstPlayable.id);
      setSelectedTrackIds([firstPlayable.id]);
      setDuration(firstPlayable.duration);
      setDismissedLinkBar(false);
      flashToast(`Caricata “${playlist.name}” (${hydrated.length} brani)`);
      if (firstPlayable.sourceType !== 'file' || firstPlayable.url) {
        setTimeout(() => void playTrackById(firstPlayable.id), 60);
      }
    },
    [flashToast, playTrackById]
  );

  const handleDeleteSavedPlaylist = useCallback(
    async (id: string) => {
      await deleteSavedPlaylist(id);
      await refreshLibraryFromDb();
      flashToast('Playlist eliminata');
    },
    [refreshLibraryFromDb, flashToast]
  );

  const handleLoadAllStoredMp3s = useCallback(async () => {
    const recs = await getAllStoredAudio();
    if (recs.length === 0) return;
    const rawTracks = recs
      .sort((a, b) => (b.lastPlayedAt ?? b.savedAt) - (a.lastPlayedAt ?? a.savedAt))
      .map((r) => r.track);
    const hydrated = await hydrateTracksFromDb(rawTracks, blobUrlCacheRef.current);
    if (hydrated.length > 0) {
      setTracks(hydrated);
      setCurrentTrackId(hydrated[0].id);
      setSelectedTrackIds([hydrated[0].id]);
      flashToast(`Caricati tutti i ${hydrated.length} MP3 salvati`);
      setTimeout(() => void playTrackById(hydrated[0].id), 60);
    }
  }, [flashToast, playTrackById]);

  const handleAddStoredMp3ToPlaylist = useCallback(
    async (rec: StoredAudioRecord) => {
      let blobUrl = blobUrlCacheRef.current.get(rec.id);
      if (!blobUrl) {
        blobUrl = URL.createObjectURL(rec.blob);
        blobUrlCacheRef.current.set(rec.id, blobUrl);
      }
      const track: Track = { ...rec.track, url: blobUrl };
      setTracks((prev) => {
        if (prev.some((t) => t.id === track.id)) return prev;
        return [...prev, track];
      });
      flashToast(`Aggiunto alla playlist: ${track.title}`);
    },
    [flashToast]
  );

  const handleDeleteStoredMp3 = useCallback(
    async (id: string) => {
      await deleteStoredAudioById(id);
      const cached = blobUrlCacheRef.current.get(id);
      if (cached) {
        URL.revokeObjectURL(cached);
        blobUrlCacheRef.current.delete(id);
      }
      setTracks((prev) => prev.filter((t) => t.id !== id));
      await refreshLibraryFromDb();
      flashToast('MP3 rimosso dalla memoria locale');
    },
    [refreshLibraryFromDb, flashToast]
  );

  // Import .M3U / .M3U8 / .PLS playlist directly into Winamp (zero confusing modal!)
  const handleImportM3u = useCallback(
    async (file: File) => {
      const entries = await parsePlaylistFile(file);
      if (entries.length === 0) {
        flashToast(`La playlist ${file.name} non contiene brani leggibili.`);
        return;
      }

      const storedRecords = await getAllStoredAudio();
      const storedCandidates = storedRecords.map((rec) => ({
        item: rec,
        fileName: rec.track.fileName,
        artist: rec.track.artist,
        title: rec.track.title,
      }));
      const liveCandidates = tracksRef.current
        .filter((t) => t.sourceType !== 'file' || Boolean(t.url))
        .map((t) => ({
          item: t,
          fileName: t.fileName,
          artist: t.artist,
          title: t.title,
        }));
      const demoCandidates = INITIAL_DEMO_TRACKS.map((d) => ({
        item: d,
        fileName: d.fileName,
        artist: d.artist,
        title: d.title,
      }));

      const resolvedSlots: (Track | null)[] = new Array(entries.length).fill(null);
      const unmatchedIndices: number[] = [];

      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        if (entry.isHttpUrl) {
          const meta = parseFilenameToTrackMeta(entry.extinfTitle || entry.fileName || 'Stream');
          resolvedSlots[i] = {
            id: `m3u-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            artist: meta.artist,
            title: meta.title,
            album: file.name,
            year: '2000',
            genre: 'M3U Stream',
            duration: entry.durationSec,
            bitrate: 128,
            sampleRate: 44,
            channels: 'STEREO',
            sourceType: 'url',
            url: entry.rawPath,
            fileName: entry.rawPath,
          };
          continue;
        }

        // 1. Match against MP3s saved in IndexedDB
        const storedMatch = findBestTrackMatch(entry, storedCandidates);
        if (storedMatch) {
          let blobUrl = blobUrlCacheRef.current.get(storedMatch.id);
          if (!blobUrl) {
            blobUrl = URL.createObjectURL(storedMatch.blob);
            blobUrlCacheRef.current.set(storedMatch.id, blobUrl);
          }
          resolvedSlots[i] = { ...storedMatch.track, url: blobUrl };
          continue;
        }

        // 2. Match against currently loaded playable tracks
        const liveMatch = findBestTrackMatch(entry, liveCandidates);
        if (liveMatch) {
          resolvedSlots[i] = { ...liveMatch };
          continue;
        }

        // 3. Match against built-in demo tracks
        const demoMatch = findBestTrackMatch(entry, demoCandidates);
        if (demoMatch) {
          resolvedSlots[i] = { ...demoMatch };
          continue;
        }

        unmatchedIndices.push(i);
      }

      // 4. On Android APK, resolve remaining tracks directly from phone MediaStore
      if (unmatchedIndices.length > 0) {
        const androidBridge = (
          window as unknown as {
            AndroidWinamp?: {
              resolveLocalAudioTracks?: (entriesJson: string) => string;
            };
          }
        ).AndroidWinamp;

        if (androidBridge?.resolveLocalAudioTracks) {
          try {
            const payload = unmatchedIndices.map((idx) => ({
              index: idx,
              rawPath: entries[idx].rawPath,
              fileName: entries[idx].fileName,
              extinfTitle: entries[idx].extinfTitle,
            }));
            const rawResp = androidBridge.resolveLocalAudioTracks(JSON.stringify(payload));
            const matches = JSON.parse(rawResp) as Array<{
              index: number;
              mediaId: number;
              url: string;
              fileName: string;
              title: string;
              artist: string;
              album: string;
              year?: string;
              genre?: string;
              durationSec: number;
            }>;

            for (const m of matches) {
              const entry = entries[m.index];
              if (!entry || !m.url) continue;
              const fallbackMeta = parseFilenameToTrackMeta(
                m.fileName || entry.extinfTitle || entry.fileName || 'Traccia Audio'
              );
              resolvedSlots[m.index] = {
                id: `android-media-${m.mediaId}`,
                artist: m.artist?.trim() || fallbackMeta.artist,
                title: m.title?.trim() || fallbackMeta.title,
                album: m.album?.trim() || 'Telefono Android',
                year: m.year?.trim() || String(new Date().getFullYear()),
                genre: m.genre?.trim() || 'Audio Telefono',
                duration: m.durationSec > 0 ? m.durationSec : entry.durationSec,
                bitrate: 192,
                sampleRate: 44,
                channels: 'STEREO',
                sourceType: 'url',
                url: m.url,
                fileName: m.fileName || entry.fileName,
              };
            }
          } catch {
            // Ignore bridge errors
          }
        }
      }

      // 5. On Web, if a Music folder handle was previously remembered, auto-resolve silently with 0 clicks
      const stillMissingAfterAndroid = entries
        .map((_, idx) => idx)
        .filter((idx) => resolvedSlots[idx] === null);

      if (stillMissingAfterAndroid.length > 0) {
        const savedDir = (await loadMusicDirHandle()) as FsDirectoryHandleLike | null;
        if (savedDir) {
          const dirAudioFiles = await scanDirectoryHandleForAudio(savedDir, false);
          if (dirAudioFiles.length > 0) {
            const dirCandidates = dirAudioFiles.map((f) => {
              const meta = parseFilenameToTrackMeta(f.name);
              return { item: f, fileName: f.name, artist: meta.artist, title: meta.title };
            });
            for (const idx of stillMissingAfterAndroid) {
              const matchedFile = findBestTrackMatch(entries[idx], dirCandidates);
              if (!matchedFile) continue;
              const blobUrl = URL.createObjectURL(matchedFile);
              const dur = await readAudioFileDuration(blobUrl);
              const fallbackMeta = parseFilenameToTrackMeta(matchedFile.name);
              const embeddedTags =
                /\.mp3$/i.test(matchedFile.name) || matchedFile.type === 'audio/mpeg'
                  ? await readId3TagsFromBlob(matchedFile)
                  : null;
              const id = `file-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
              blobUrlCacheRef.current.set(id, blobUrl);
              const track: Track = {
                id,
                artist: embeddedTags?.artist || fallbackMeta.artist,
                title: embeddedTags?.title || fallbackMeta.title,
                album: embeddedTags?.album || 'MP3 Salvati',
                year: embeddedTags?.year || String(new Date().getFullYear()),
                genre: embeddedTags?.genre || 'Audio Locale',
                duration: dur,
                bitrate: 192,
                sampleRate: 44,
                channels: 'STEREO',
                sourceType: 'file',
                url: blobUrl,
                fileName: matchedFile.name,
              };
              await saveAudioBlob(track, matchedFile);
              resolvedSlots[idx] = track;
            }
          }
        }
      }

      // Build final playlist directly — keep every .M3U entry in its exact order immediately!
      const cleanName = file.name.replace(/\.(m3u8?|pls)(\.txt)?$/i, '').trim() || 'Playlist M3U';
      const finalTracks: Track[] = entries.map((entry, idx) => {
        const existing = resolvedSlots[idx];
        if (existing) return existing;
        const meta = parseFilenameToTrackMeta(entry.extinfTitle || entry.fileName || entry.rawPath);
        return {
          id: `m3u-pending-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          artist: meta.artist,
          title: meta.title,
          album: cleanName,
          year: String(new Date().getFullYear()),
          genre: 'Playlist M3U',
          duration: entry.durationSec,
          bitrate: 192,
          sampleRate: 44,
          channels: 'STEREO',
          sourceType: 'file',
          url: undefined,
          fileName: entry.fileName || `${meta.artist} - ${meta.title}.mp3`,
        };
      });

      const playableTracks = finalTracks.filter((t) => t.sourceType !== 'file' || Boolean(t.url));
      const firstTrack = playableTracks[0] ?? finalTracks[0];

      setTracks(finalTracks);
      currentTrackIdRef.current = firstTrack.id;
      setCurrentTrackId(firstTrack.id);
      setSelectedTrackIds([firstTrack.id]);
      setDuration(firstTrack.duration);
      setDismissedLinkBar(false);

      await saveNamedPlaylist(cleanName, finalTracks);
      await refreshLibraryFromDb();

      if (playableTracks.length === finalTracks.length) {
        flashToast(`Playlist “${cleanName}” caricata (${finalTracks.length} brani)`);
        setTimeout(() => void playTrackById(firstTrack.id), 60);
      } else if (playableTracks.length > 0) {
        flashToast(
          `Caricata “${cleanName}” (${playableTracks.length}/${finalTracks.length} brani pronti)`
        );
        setTimeout(() => void playTrackById(firstTrack.id), 60);
      } else {
        flashToast(`Caricata “${cleanName}” (${finalTracks.length} brani) — collega gli MP3 per ascoltare`);
      }
    },
    [flashToast, playTrackById, refreshLibraryFromDb]
  );

  handleImportM3uRef.current = handleImportM3u;

  // One-click Music Folder connector on supporting desktop browsers (remembers handle in IndexedDB)
  const handleConnectMusicFolder = useCallback(async () => {
    const picker = (
      window as unknown as {
        showDirectoryPicker?: (opts?: { mode?: 'read' }) => Promise<FsDirectoryHandleLike>;
      }
    ).showDirectoryPicker;

    if (!picker) {
      fileInputRef.current?.click();
      return;
    }

    try {
      const dirHandle = await picker({ mode: 'read' });
      await saveMusicDirHandle(dirHandle);
      const audioFiles = await scanDirectoryHandleForAudio(dirHandle, true);
      if (audioFiles.length === 0) {
        flashToast('Nessun file MP3 trovato nella cartella scelta.');
        return;
      }

      // Filter only matching files for current unlinked tracks so large folders stay super fast
      const unlinked = tracksRef.current.filter((t) => t.sourceType === 'file' && !t.url);
      if (unlinked.length > 0) {
        const candidates = audioFiles.map((f) => {
          const meta = parseFilenameToTrackMeta(f.name);
          return { item: f, fileName: f.name, artist: meta.artist, title: meta.title };
        });
        const matched = new Set<File>();
        for (const t of unlinked) {
          const m = findBestTrackMatch(
            { fileName: t.fileName || `${t.artist} - ${t.title}.mp3`, extinfTitle: `${t.artist} - ${t.title}` },
            candidates
          );
          if (m) matched.add(m);
        }
        if (matched.size > 0) {
          await handleAddAudioFiles(Array.from(matched));
          return;
        }
        flashToast('Nessun MP3 corrispondente trovato in quella cartella.');
      }
    } catch {
      // User cancelled picker
    }
  }, [flashToast, handleAddAudioFiles]);

  // Save ID3v2.3 tags into Winamp + IndexedDB MP3 blob + direct original MP3 on Android APK (or download MP3 on Web)
  const handleSaveTrackTags = useCallback(
    async (updated: Track, downloadUpdatedMp3 = false) => {
      setTracks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));

      const tags = {
        title: updated.title,
        artist: updated.artist,
        album: updated.album,
        year: updated.year,
        genre: updated.genre,
      };
      const isMp3Track =
        /\.mp3$/i.test(updated.fileName || '') ||
        updated.id.startsWith('android-media-') ||
        updated.sourceType === 'file';

      let taggedBlob: Blob | undefined;
      if (updated.sourceType === 'file') {
        const existingBlob = await getAudioBlobById(updated.id);
        if (existingBlob) {
          const looksMp3 =
            /\.mp3$/i.test(updated.fileName || '') ||
            existingBlob.type.toLowerCase().includes('mpeg') ||
            existingBlob.type.toLowerCase().includes('mp3');
          if (looksMp3) {
            try {
              taggedBlob = await writeId3TagsToMp3Blob(existingBlob, tags);
              const newUrl = URL.createObjectURL(taggedBlob);
              blobUrlCacheRef.current.set(updated.id, newUrl);
              setTracks((prev) =>
                prev.map((t) => (t.id === updated.id ? { ...updated, url: newUrl } : t))
              );
            } catch {
              // Fall back to metadata-only update
            }
          }
        }
        await updateStoredAudioMeta(updated, taggedBlob);
      }

      // Always sync edited tags across all saved playlists (works for both Web IndexedDB & Android MediaStore tracks)
      await syncTrackMetaAcrossSavedPlaylists(updated);
      await refreshLibraryFromDb();

      // On Android APK, write ID3v2.3 tags directly into the original .mp3 file on device storage
      const androidBridge = (
        window as unknown as {
          AndroidWinamp?: {
            writeMp3Tags?: (
              mediaId: number,
              fileName: string,
              title: string,
              artist: string,
              album: string,
              year: string,
              genre: string
            ) => void;
          };
        }
      ).AndroidWinamp;

      if (androidBridge?.writeMp3Tags && isMp3Track) {
        const mediaIdMatch = updated.id.match(/^android-media-(\d+)$/);
        const mediaId = mediaIdMatch ? Number(mediaIdMatch[1]) : 0;
        try {
          androidBridge.writeMp3Tags(
            mediaId,
            updated.fileName || `${updated.artist} - ${updated.title}.mp3`,
            updated.title,
            updated.artist,
            updated.album,
            updated.year,
            updated.genre
          );
          return;
        } catch {
          // Fall through to standard confirmation toast
        }
      }

      if (downloadUpdatedMp3 && taggedBlob) {
        downloadMp3Blob(
          taggedBlob,
          updated.fileName || `${updated.artist} - ${updated.title}.mp3`
        );
        flashToast('Tag ID3v2 scritti e file .MP3 scaricato!');
        return;
      }

      flashToast('Tag ID3v2 aggiornati');
    },
    [flashToast, refreshLibraryFromDb]
  );

  // Export M3U playlist — opens dedicated modal with real native <a download>, OS file picker & mobile share
  const handleExportM3u = useCallback(() => {
    if (tracks.length === 0) {
      flashToast('La playlist è vuota: aggiungi prima almeno un brano.');
      return;
    }
    const lines = ['#EXTM3U'];
    tracks.forEach((t) => {
      lines.push(`#EXTINF:${Math.round(t.duration)},${t.artist} - ${t.title}`);
      const isInternalAndroidUrl = Boolean(
        t.url && /^https?:\/\/appassets\.androidplatform\.net\//i.test(t.url)
      );
      lines.push(
        t.sourceType === 'url' && t.url && !isInternalAndroidUrl
          ? t.url
          : t.fileName || `${t.artist} - ${t.title}.mp3`
      );
    });
    const content = lines.join('\r\n') + '\r\n';
    setExportM3uContent(content);
  }, [tracks, flashToast]);

  // Re-stack / magnetically dock all windows neatly
  const resetWindowStack = useCallback(() => {
    setMobilePlHeightOverride(null);
    const mainH = shaded.main ? 16 : 116;
    const eqH = shaded.eq ? 16 : 116;
    const plH = shaded.pl ? 16 : plHeight;
    setPositions({
      main: { x: 0, y: 0 },
      eq: { x: 0, y: mainH },
      pl: { x: 0, y: showEq ? mainH + eqH : mainH },
      vis: isMobile
        ? { x: 0, y: mainH + (showEq ? eqH : 0) + (showPl ? plH : 0) }
        : { x: 282, y: 0 },
    });
    flashToast('Finestre Winamp riallineate');
  }, [shaded.main, shaded.eq, shaded.pl, plHeight, showEq, showPl, isMobile, flashToast]);

  // Restore Winamp completely to initial factory settings
  const handleResetDefaults = useCallback(() => {
    engineRef.current?.stop();
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }

    const defaultScale =
      typeof window !== 'undefined'
        ? window.innerWidth < 640
          ? 1.25
          : window.innerWidth < 1200
            ? 1.35
            : 1.5
        : 1.5;

    setSkinId('winamp-classic-98');
    setBackdropId('studio-slate');
    setPlayerScale(defaultScale);
    setVolume(0.78);
    setBalance(0);
    setShuffle(false);
    setRepeat(true);
    setVisualizerMode('spectrum');
    setTickerOverride(null);

    setEqEnabled(true);
    setAutoEq(false);
    setPreamp(initialScreenshotPreset.preamp);
    setEqBands([...initialScreenshotPreset.bands]);
    setActivePresetId(initialScreenshotPreset.id);
    setCustomPresets([]);
    engineRef.current?.setEqEnabled(true);
    engineRef.current?.setAllEqBands(initialScreenshotPreset.preamp, initialScreenshotPreset.bands);
    engineRef.current?.setVolume(0.78);
    engineRef.current?.setBalance(0);

    setShowEq(true);
    setShowPl(true);
    setShowVis(false);
    setAlwaysOnTop(false);
    setShaded({ main: false, eq: false, pl: false });
    setPlHeight(154);
    setMobilePlHeightOverride(null);
    setPositions({
      main: { x: 0, y: 0 },
      eq: { x: 0, y: 116 },
      pl: { x: 0, y: 232 },
      vis: { x: 282, y: 0 },
    });
    setZOrder(['main', 'eq', 'pl', 'vis']);

    setTracks(INITIAL_DEMO_TRACKS);
    setCurrentTrackId(INITIAL_DEMO_TRACKS[0].id);
    setSelectedTrackIds([INITIAL_DEMO_TRACKS[0].id]);
    setCurrentTime(0);
    setDuration(INITIAL_DEMO_TRACKS[0].duration);
    setRecentTrackIds([]);

    flashToast('Winamp ripristinato alle impostazioni iniziali');
  }, [flashToast, initialScreenshotPreset]);

  // Toggle windowshade while keeping docked windows flush
  const handleToggleShade = useCallback((win: 'main' | 'eq' | 'pl') => {
    setShaded((prev) => {
      const nextVal = !prev[win];
      const delta = nextVal ? -100 : 100;
      if (win === 'main') {
        setPositions((pos) => ({
          ...pos,
          eq:
            pos.eq.x === pos.main.x && Math.abs(pos.eq.y - (pos.main.y + (prev.main ? 16 : 116))) <= 8
              ? { ...pos.eq, y: pos.eq.y + delta }
              : pos.eq,
          pl:
            pos.pl.x === pos.main.x && pos.pl.y > pos.main.y
              ? { ...pos.pl, y: pos.pl.y + delta }
              : pos.pl,
        }));
      } else if (win === 'eq') {
        setPositions((pos) => ({
          ...pos,
          pl:
            pos.pl.x === pos.eq.x && Math.abs(pos.pl.y - (pos.eq.y + (prev.eq ? 16 : 116))) <= 8
              ? { ...pos.pl, y: pos.pl.y + delta }
              : pos.pl,
        }));
      }
      return { ...prev, [win]: nextVal };
    });
  }, []);

  // Magnetic Window Dragging (desktop only; mobile keeps windows docked vertically for clean touch scroll)
  const startWindowDrag = useCallback(
    (winId: WindowId) => (e: React.PointerEvent) => {
      if (isMobile) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      setZOrder((prev) => [...prev.filter((id) => id !== winId), winId]);

      const startX = e.clientX;
      const startY = e.clientY;
      const startPositions = { ...positions };
      const getHeight = (id: WindowId) => {
        if (id === 'main') return shaded.main ? 16 : 116;
        if (id === 'eq') return shaded.eq ? 16 : 116;
        if (id === 'pl') return shaded.pl ? 16 : plHeight;
        return 176;
      };

      const onMove = (ev: PointerEvent) => {
        const dx = (ev.clientX - startX) / effectiveScale;
        const dy = (ev.clientY - startY) / effectiveScale;

        if (winId === 'main') {
          setPositions({
            main: { x: Math.round(startPositions.main.x + dx), y: Math.round(startPositions.main.y + dy) },
            eq: { x: Math.round(startPositions.eq.x + dx), y: Math.round(startPositions.eq.y + dy) },
            pl: { x: Math.round(startPositions.pl.x + dx), y: Math.round(startPositions.pl.y + dy) },
            vis: { x: Math.round(startPositions.vis.x + dx), y: Math.round(startPositions.vis.y + dy) },
          });
          return;
        }

        let nx = Math.round(startPositions[winId].x + dx);
        let ny = Math.round(startPositions[winId].y + dy);

        const snapDist = 14;
        const others: WindowId[] = (['main', 'eq', 'pl', 'vis'] as WindowId[]).filter((id) => {
          if (id === winId) return false;
          if (id === 'eq' && !showEq) return false;
          if (id === 'pl' && !showPl) return false;
          if (id === 'vis' && !showVis) return false;
          return true;
        });

        const myH = getHeight(winId);
        for (const other of others) {
          const ox = startPositions[other].x;
          const oy = startPositions[other].y;
          const oh = getHeight(other);

          if (Math.abs(nx - ox) < snapDist) nx = ox;
          if (Math.abs(nx - (ox + 275)) < snapDist) nx = ox + 275;
          if (Math.abs(nx + 275 - ox) < snapDist) nx = ox - 275;

          if (Math.abs(ny - (oy + oh)) < snapDist) ny = oy + oh;
          if (Math.abs(ny + myH - oy) < snapDist) ny = oy - myH;
          if (Math.abs(ny - oy) < snapDist) ny = oy;
        }

        setPositions((prev) => ({
          ...prev,
          [winId]: { x: nx, y: ny },
        }));
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [isMobile, positions, effectiveScale, shaded, plHeight, showEq, showPl, showVis]
  );

  // Authentic Winamp Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      const key = e.key.toLowerCase();
      if (e.altKey && key === 'g') {
        e.preventDefault();
        setShowEq((v) => !v);
        return;
      }
      if (e.altKey && key === 'e') {
        e.preventDefault();
        setShowPl((v) => !v);
        return;
      }
      if (e.altKey && key === '3') {
        e.preventDefault();
        if (currentTrack) setTrackInfoTargetId(currentTrack.id);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 'd') {
        e.preventDefault();
        setPlayerScale((s) => (s >= 1.9 ? 1.25 : 2));
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (key === 'z') {
        playPrevTrack();
      } else if (key === 'x') {
        handlePlay();
      } else if (key === 'c') {
        handlePause();
      } else if (key === 'v') {
        handleStop();
      } else if (key === 'b') {
        playNextTrack(false);
      } else if (key === 'l') {
        fileInputRef.current?.click();
      } else if (key === 's') {
        handleToggleShuffle();
      } else if (key === 'r') {
        handleToggleRepeat();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setVolume((v) => {
          const next = Math.min(1, Math.round((v + 0.05) * 100) / 100);
          setTickerOverride(`VOLUME: ${Math.round(next * 100)}%`);
          window.setTimeout(() => setTickerOverride(null), 700);
          return next;
        });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setVolume((v) => {
          const next = Math.max(0, Math.round((v - 0.05) * 100) / 100);
          setTickerOverride(`VOLUME: ${Math.round(next * 100)}%`);
          window.setTimeout(() => setTickerOverride(null), 700);
          return next;
        });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleSeek(currentTime + 5);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleSeek(Math.max(0, currentTime - 5));
      } else if (e.key === 'Delete' && selectedTrackIds.length > 0) {
        setTracks((prev) => prev.filter((t) => !selectedTrackIds.includes(t.id)));
        setSelectedTrackIds([]);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentTime,
    currentTrack,
    handlePause,
    handlePlay,
    handleSeek,
    handleStop,
    handleToggleRepeat,
    handleToggleShuffle,
    playNextTrack,
    playPrevTrack,
    selectedTrackIds,
  ]);

  const trackInfoTarget = useMemo(
    () => tracks.find((t) => t.id === trackInfoTargetId) ?? null,
    [tracks, trackInfoTargetId]
  );

  // Adaptive mobile playlist height: fills the remaining safe viewport height cleanly without overlapping system bars
  const autoMobilePlHeight = useMemo(() => {
    const mainH = shaded.main ? 16 : 116;
    const eqH = showEq ? (shaded.eq ? 16 : 116) : 0;
    const availH = Math.max(300, mainSize.height || viewportHeight - 48);
    const availUnscaledH = Math.floor((availH - 8) / effectiveScale);
    return Math.max(154, Math.min(540, availUnscaledH - mainH - eqH));
  }, [shaded.main, shaded.eq, showEq, mainSize.height, viewportHeight, effectiveScale]);

  const effectivePlHeight = isMobile ? (mobilePlHeightOverride ?? autoMobilePlHeight) : plHeight;

  // On mobile keep windows cleanly docked vertically so toggling EQ/PL leaves zero empty gaps
  const effectivePositions = useMemo(() => {
    if (!isMobile) return positions;
    const mainH = shaded.main ? 16 : 116;
    const eqH = showEq ? (shaded.eq ? 16 : 116) : 0;
    const plH = showPl ? (shaded.pl ? 16 : effectivePlHeight) : 0;
    return {
      main: { x: 0, y: 0 },
      eq: { x: 0, y: mainH },
      pl: { x: 0, y: mainH + eqH },
      vis: { x: 0, y: mainH + eqH + plH },
    };
  }, [isMobile, positions, shaded.main, shaded.eq, shaded.pl, showEq, showPl, effectivePlHeight]);

  // Compute exact unscaled bounding dimensions of visible stack for clean centering & mobile scrolling
  const stackUnscaledWidth = showVis && !isMobile ? 560 : 275;
  const stackUnscaledHeight = useMemo(() => {
    const mainH = shaded.main ? 16 : 116;
    const eqH = showEq ? (shaded.eq ? 16 : 116) : 0;
    const plH = showPl ? (shaded.pl ? 16 : effectivePlHeight) : 0;
    const visExtra = showVis && isMobile ? 180 : 0;
    if (isMobile) {
      return mainH + eqH + plH + visExtra;
    }
    return Math.max(380, mainH + eqH + plH + 12);
  }, [shaded.main, shaded.eq, shaded.pl, showEq, showPl, effectivePlHeight, showVis, isMobile]);

  return (
    <div className="min-h-[100dvh] h-[100dvh] flex flex-col bg-[#0b0f17] text-slate-100 overflow-hidden">
      {/* Hidden Global Audio File Input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="audio/*,.mp3,.wav,.ogg,.flac,.m4a,.aac,.m3u,.m3u8,.pls"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) void handleAddAudioFiles(e.target.files);
          e.target.value = '';
        }}
      />
      {/* Hidden Unrestricted Playlist Input (no accept filter so Android Chrome/ColorOS always shows .m3u files) */}
      <input
        ref={m3uPickerInputRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportM3u(f);
          e.target.value = '';
        }}
      />

      {/* CLEAN 3-ZONE TOP NAVIGATION BAR WITH WINAMP ICON & RESPONSIVE MOBILE MENU */}
      <header className="h-12 md:h-14 px-3 sm:px-5 md:px-6 flex items-center justify-between gap-3 md:gap-8 bg-[#0e131e] border-b border-slate-800/90 shrink-0 z-40 relative">
        {/* Zone 1: Iconic Winamp Lightning Icon + Single-line Brand Wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            resetWindowStack();
          }}
          className="flex items-center gap-2.5 text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          <WinampHeaderLogo />
          <span>
            {typeof window !== 'undefined' &&
            Boolean((window as unknown as { AndroidWinamp?: unknown }).AndroidWinamp)
              ? 'Winamp'
              : 'Winamp Online'}
          </span>
        </a>

        {/* Zone 2: Clean Desktop Navigation Links (zero horizontal scroll!) */}
        <nav className="hidden md:flex items-center gap-6 lg:gap-7 text-sm font-medium text-slate-300">
          <button
            type="button"
            onClick={() => setShowSavedPlaylistsModal(true)}
            className="whitespace-nowrap shrink-0 hover:text-white transition-colors cursor-pointer"
          >
            Playlist Salvate
          </button>
          <button
            type="button"
            onClick={() => setShowVis((v) => !v)}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              showVis ? 'text-blue-400' : 'hover:text-white'
            }`}
          >
            Visualizzatore
          </button>
          <button
            type="button"
            onClick={resetWindowStack}
            className="whitespace-nowrap shrink-0 hover:text-white transition-colors cursor-pointer"
          >
            Riallinea
          </button>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="whitespace-nowrap shrink-0 hover:text-white transition-colors cursor-pointer"
          >
            Reimposta
          </button>
          <button
            type="button"
            onClick={() => setShowSkinPanel((v) => !v)}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              showSkinPanel ? 'text-blue-400' : 'hover:text-white'
            }`}
          >
            Temi &amp; Skin
          </button>
        </nav>

        {/* Zone 3: Primary CTA (+ clean Mobile Menu button on < md) */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 sm:px-4 py-1.5 md:py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Carica MP3</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Chiudi menu' : 'Apri menu'}
            className="md:hidden w-9 h-9 flex items-center justify-center rounded-lg bg-slate-800/80 border border-slate-700 text-slate-100 hover:bg-slate-700 transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Clean Mobile Dropdown Menu (replaces cramped horizontal scrolling!) */}
        {mobileMenuOpen && (
          <>
            <div
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 top-12 bg-black/60 z-40 md:hidden"
            />
            <div className="absolute left-0 right-0 top-12 z-50 md:hidden bg-[#121826] border-b border-slate-700/90 shadow-2xl p-3 space-y-1">
              {[
                {
                  label: 'Temi & Skin Storiche',
                  active: showSkinPanel,
                  onClick: () => {
                    setShowSkinPanel((v) => !v);
                    setMobileMenuOpen(false);
                  },
                },
                {
                  label: 'Carica Playlist .M3U dal telefono',
                  active: false,
                  onClick: () => {
                    setMobileMenuOpen(false);
                    m3uPickerInputRef.current?.click();
                  },
                },
                {
                  label: `Playlist Salvate & MP3 (${savedPlaylists.length})`,
                  active: false,
                  onClick: () => {
                    setShowSavedPlaylistsModal(true);
                    setMobileMenuOpen(false);
                  },
                },
                {
                  label: showEq ? 'Equalizzatore: Visibile' : 'Equalizzatore: Nascosto',
                  active: showEq,
                  onClick: () => {
                    setShowEq((v) => !v);
                    setMobileMenuOpen(false);
                  },
                },
                {
                  label: showPl ? 'Playlist: Visibile' : 'Playlist: Nascosta',
                  active: showPl,
                  onClick: () => {
                    setShowPl((v) => !v);
                    setMobileMenuOpen(false);
                  },
                },
                {
                  label: 'Visualizzatore AVS / Milkdrop',
                  active: showVis,
                  onClick: () => {
                    setShowVis((v) => !v);
                    setMobileMenuOpen(false);
                  },
                },
                {
                  label: 'Riallinea Finestre',
                  active: false,
                  onClick: () => {
                    resetWindowStack();
                    setMobileMenuOpen(false);
                  },
                },
                {
                  label: 'Info Winamp & Scorciatoie',
                  active: false,
                  onClick: () => {
                    setShowAboutModal(true);
                    setMobileMenuOpen(false);
                  },
                },
                {
                  label: 'Reimposta impostazioni iniziali',
                  active: false,
                  onClick: () => {
                    handleResetDefaults();
                    setMobileMenuOpen(false);
                  },
                },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.onClick}
                  className={`w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors flex items-center justify-between cursor-pointer ${
                    item.active
                      ? 'bg-blue-600/20 text-blue-300'
                      : 'text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.active && <span className="text-xs text-blue-400">Attivo</span>}
                </button>
              ))}
            </div>
          </>
        )}
      </header>

      {/* WORKSPACE BODY: RETRO DESKTOP CANVAS + SKIN GALLERY SIDEBAR */}
      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {/* Interactive Retro Desktop Stage — strict vertical-only scroll on mobile */}
        <main
          ref={mainRef}
          className="flex-1 relative overflow-y-auto overflow-x-hidden flex flex-col items-center justify-start md:justify-center px-1 py-1 md:p-10 w-full max-w-full"
          style={{ background: backdrop.cssBackground }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('Files')) {
              e.preventDefault();
              setDesktopDragActive(true);
            }
          }}
          onDragLeave={() => setDesktopDragActive(false)}
          onDrop={(e) => {
            setDesktopDragActive(false);
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              e.preventDefault();
              void handleAddAudioFiles(e.dataTransfer.files);
            }
          }}
        >
          {/* Optional Subtle Desktop Studio Grid */}
          {backdrop.gridOverlay && (
            <div
              aria-hidden="true"
              className="pointer-events-none fixed inset-0 opacity-20"
              style={{
                backgroundImage:
                  'linear-gradient(rgba(148, 163, 184, 0.14) 1px, transparent 1px), linear-gradient(90deg, rgba(148, 163, 184, 0.14) 1px, transparent 1px)',
                backgroundSize: '36px 36px',
              }}
            />
          )}

          {/* File Drop Overlay */}
          {desktopDragActive && (
            <div className="fixed inset-4 z-50 rounded-2xl border-2 border-dashed border-blue-400 bg-slate-950/85 flex flex-col items-center justify-center text-center pointer-events-none">
              <p className="text-lg font-semibold text-white">Rilascia i tuoi file MP3 / WAV / OGG</p>
              <p className="text-xs text-slate-300 mt-1">
                Verranno aggiunti e salvati nella tua libreria Winamp
              </p>
            </div>
          )}

          {/* Scaled Winamp Window Stack Container */}
          <div
            className="relative shrink-0 md:my-auto"
            style={{
              width: stackUnscaledWidth * effectiveScale,
              height: stackUnscaledHeight * effectiveScale,
            }}
          >
            <div
              className="absolute top-0 left-0 origin-top-left"
              style={{
                transform: `scale(${effectiveScale})`,
                width: 275,
                height: stackUnscaledHeight,
              }}
            >
              {/* MAIN PLAYER WINDOW */}
              <div
                style={{
                  position: 'absolute',
                  left: effectivePositions.main.x,
                  top: effectivePositions.main.y,
                  zIndex: zOrder.indexOf('main') + (alwaysOnTop ? 20 : 10),
                }}
              >
                <MainWindow
                  skin={skin}
                  engine={engineRef.current}
                  currentTrack={currentTrack}
                  trackIndex={Math.max(0, currentTrackIndex)}
                  playState={playState}
                  currentTime={currentTime}
                  duration={duration}
                  volume={volume}
                  balance={balance}
                  shuffle={shuffle}
                  repeat={repeat}
                  showEq={showEq}
                  showPl={showPl}
                  showVis={showVis}
                  alwaysOnTop={alwaysOnTop}
                  doubleSize={playerScale >= 1.9}
                  shaded={shaded.main}
                  tickerOverride={tickerOverride}
                  visualizerMode={visualizerMode}
                  onStartDrag={startWindowDrag('main')}
                  onPlay={handlePlay}
                  onPause={handlePause}
                  onStop={handleStop}
                  onPrev={playPrevTrack}
                  onNext={() => playNextTrack(false)}
                  onEject={() => fileInputRef.current?.click()}
                  onSeek={handleSeek}
                  onVolumeChange={setVolume}
                  onBalanceChange={setBalance}
                  onToggleShuffle={handleToggleShuffle}
                  onToggleRepeat={handleToggleRepeat}
                  onToggleEq={() => setShowEq((v) => !v)}
                  onTogglePl={() => setShowPl((v) => !v)}
                  onToggleVis={() => setShowVis((v) => !v)}
                  onToggleAlwaysOnTop={() => setAlwaysOnTop((v) => !v)}
                  onToggleDoubleSize={() => setPlayerScale((s) => (s >= 1.9 ? 1.25 : 2))}
                  onToggleShade={() => handleToggleShade('main')}
                  onOpenOptions={() => setShowSkinPanel(true)}
                  onOpenTrackInfo={() => {
                    if (currentTrack) setTrackInfoTargetId(currentTrack.id);
                  }}
                  onOpenAbout={() => setShowAboutModal(true)}
                  onResetDefaults={handleResetDefaults}
                  onCycleVisualizerMode={() =>
                    setVisualizerMode((m) =>
                      m === 'spectrum' ? 'oscilloscope' : m === 'oscilloscope' ? 'off' : 'spectrum'
                    )
                  }
                  onTickerMessage={setTickerOverride}
                />
              </div>

              {/* EQUALIZER WINDOW */}
              {showEq && (
                <div
                  style={{
                    position: 'absolute',
                    left: effectivePositions.eq.x,
                    top: effectivePositions.eq.y,
                    zIndex: zOrder.indexOf('eq') + 10,
                  }}
                >
                  <EqualizerWindow
                    skin={skin}
                    eqEnabled={eqEnabled}
                    autoEq={autoEq}
                    preamp={preamp}
                    bands={eqBands}
                    presets={allPresets}
                    activePresetId={activePresetId}
                    shaded={shaded.eq}
                    onStartDrag={startWindowDrag('eq')}
                    onToggleEqEnabled={() => setEqEnabled((v) => !v)}
                    onToggleAutoEq={() => setAutoEq((v) => !v)}
                    onPreampChange={(db) => {
                      setPreamp(db);
                      setActivePresetId('custom');
                    }}
                    onBandChange={handleBandChange}
                    onSelectPreset={(preset) => {
                      setPreamp(preset.preamp);
                      setEqBands([...preset.bands]);
                      setActivePresetId(preset.id);
                      engineRef.current?.setAllEqBands(preset.preamp, preset.bands);
                      setTickerOverride(`EQ PRESET: ${preset.name.toUpperCase()}`);
                      window.setTimeout(() => setTickerOverride(null), 1100);
                    }}
                    onSaveCustomPreset={(name) => {
                      const newPreset: EqPreset = {
                        id: `custom-${Date.now()}`,
                        name,
                        preamp,
                        bands: [...eqBands],
                        custom: true,
                      };
                      setCustomPresets((prev) => [...prev, newPreset]);
                      setActivePresetId(newPreset.id);
                      flashToast(`Preset EQ “${name}” salvato`);
                    }}
                    onResetFlat={() => {
                      const zeros = new Array(10).fill(0);
                      setPreamp(0);
                      setEqBands(zeros);
                      setActivePresetId('default');
                      engineRef.current?.setAllEqBands(0, zeros);
                    }}
                    onToggleShade={() => handleToggleShade('eq')}
                    onClose={() => setShowEq(false)}
                    onTickerMessage={setTickerOverride}
                  />
                </div>
              )}

              {/* PLAYLIST WINDOW */}
              {showPl && (
                <div
                  style={{
                    position: 'absolute',
                    left: effectivePositions.pl.x,
                    top: effectivePositions.pl.y,
                    zIndex: zOrder.indexOf('pl') + 10,
                  }}
                >
                  <PlaylistWindow
                    skin={skin}
                    tracks={tracks}
                    currentTrackId={currentTrackId}
                    selectedTrackIds={selectedTrackIds}
                    currentTime={currentTime}
                    shaded={shaded.pl}
                    height={effectivePlHeight}
                    onStartDrag={startWindowDrag('pl')}
                    onResizeHeight={(h) => (isMobile ? setMobilePlHeightOverride(h) : setPlHeight(h))}
                    onSelectTrack={(id, multi) => {
                      setSelectedTrackIds((prev) => {
                        if (!multi) return [id];
                        return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
                      });
                    }}
                    onPlayTrack={(id) => void playTrackById(id)}
                    onReorderTracks={(from, to) => {
                      setTracks((prev) => {
                        const copy = [...prev];
                        const [moved] = copy.splice(from, 1);
                        copy.splice(to, 0, moved);
                        return copy;
                      });
                    }}
                    onDropFiles={(files) => void handleAddAudioFiles(files)}
                    onAddFilesClick={() => fileInputRef.current?.click()}
                    onAddUrlClick={() => setShowAddUrlModal(true)}
                    onRestoreDemoClick={() => {
                      setTracks(INITIAL_DEMO_TRACKS);
                      setCurrentTrackId(INITIAL_DEMO_TRACKS[0].id);
                      setSelectedTrackIds([INITIAL_DEMO_TRACKS[0].id]);
                      flashToast('Playlist demo 1999 ripristinata');
                    }}
                    onRemoveSelected={() => {
                      if (selectedTrackIds.length === 0) return;
                      setTracks((prev) => prev.filter((t) => !selectedTrackIds.includes(t.id)));
                      setSelectedTrackIds([]);
                    }}
                    onCropSelected={() => {
                      if (selectedTrackIds.length === 0) return;
                      setTracks((prev) => prev.filter((t) => selectedTrackIds.includes(t.id)));
                    }}
                    onClearPlaylist={() => {
                      handleStop();
                      setTracks([]);
                      setCurrentTrackId(null);
                      setSelectedTrackIds([]);
                    }}
                    onSelectAll={() => setSelectedTrackIds(tracks.map((t) => t.id))}
                    onSelectNone={() => setSelectedTrackIds([])}
                    onInvertSelection={() =>
                      setSelectedTrackIds((prev) =>
                        tracks.filter((t) => !prev.includes(t.id)).map((t) => t.id)
                      )
                    }
                    onSortByTitle={() =>
                      setTracks((prev) => [...prev].sort((a, b) => a.title.localeCompare(b.title)))
                    }
                    onSortByDuration={() =>
                      setTracks((prev) => [...prev].sort((a, b) => a.duration - b.duration))
                    }
                    onReverseList={() => setTracks((prev) => [...prev].reverse())}
                    onRandomizeList={() =>
                      setTracks((prev) => {
                        const copy = [...prev];
                        for (let i = copy.length - 1; i > 0; i--) {
                          const j = Math.floor(Math.random() * (i + 1));
                          [copy[i], copy[j]] = [copy[j], copy[i]];
                        }
                        return copy;
                      })
                    }
                    onOpenTrackInfo={() => {
                      const targetId = selectedTrackIds[0] || currentTrackId;
                      if (targetId) setTrackInfoTargetId(targetId);
                    }}
                    onImportM3u={(file) => void handleImportM3u(file)}
                    onExportM3u={handleExportM3u}
                    onOpenSavedPlaylists={() => setShowSavedPlaylistsModal(true)}
                    onPrev={playPrevTrack}
                    onPlay={handlePlay}
                    onPause={handlePause}
                    onStop={handleStop}
                    onNext={() => playNextTrack(false)}
                    onToggleShade={() => handleToggleShade('pl')}
                    onClose={() => setShowPl(false)}
                  />
                </div>
              )}

              {/* AVS / MILKDROP VISUALIZER WINDOW */}
              {showVis && (
                <div
                  style={{
                    position: 'absolute',
                    left: effectivePositions.vis.x,
                    top: effectivePositions.vis.y,
                    zIndex: zOrder.indexOf('vis') + 10,
                  }}
                >
                  <VisualizerWindow
                    skin={skin}
                    engine={engineRef.current}
                    playState={playState}
                    onStartDrag={startWindowDrag('vis')}
                    onClose={() => setShowVis(false)}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Subtle Desktop Hint Bar */}
          <div className="hidden md:flex pointer-events-none absolute bottom-4 left-5 right-5 items-center justify-between text-xs text-slate-300/75">
            <span>Trascina file MP3/WAV qui · Salvati automaticamente nel browser</span>
            <span>
              Skin attiva: {skin.name} · {skin.year}
            </span>
          </div>

          {/* Slim Non-Blocking Bar when Web M3U tracks need their local MP3 files linked */}
          {unlinkedTracksCount > 0 && !dismissedLinkBar && (
            <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[105] flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-900/95 border border-blue-500/50 text-xs text-slate-100 shadow-2xl max-w-[94vw]">
              <span className="truncate">
                {unlinkedTracksCount} {unlinkedTracksCount === 1 ? 'brano' : 'brani'} .M3U in attesa di MP3
              </span>
              <button
                type="button"
                onClick={() => {
                  const hasDirPicker =
                    typeof window !== 'undefined' &&
                    'showDirectoryPicker' in window &&
                    !isMobile;
                  if (hasDirPicker) {
                    void handleConnectMusicFolder();
                  } else {
                    fileInputRef.current?.click();
                  }
                }}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                {typeof window !== 'undefined' && 'showDirectoryPicker' in window && !isMobile
                  ? 'Collega cartella MP3'
                  : 'Seleziona MP3'}
              </button>
              <button
                type="button"
                onClick={() => setDismissedLinkBar(true)}
                aria-label="Chiudi avviso"
                className="p-1 text-slate-400 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Toast Feedback Notification */}
          {toastMessage && (
            <div className="fixed bottom-16 md:bottom-5 left-1/2 -translate-x-1/2 z-[110] px-4 py-2 rounded-lg bg-slate-900/95 border border-slate-700 text-xs font-medium text-slate-100 shadow-xl max-w-[90vw] text-center">
              {toastMessage}
            </div>
          )}
        </main>

        {/* HISTORICAL SKINS & THEMES PANEL (Desktop side rail / Mobile overlay drawer) */}
        {showSkinPanel && (
          <>
            <div
              onClick={() => setShowSkinPanel(false)}
              className="fixed inset-0 top-12 md:top-14 bg-black/55 z-30 lg:hidden"
            />
            <div className="fixed top-12 md:top-14 bottom-0 right-0 z-40 w-[340px] max-w-[92vw] lg:static lg:inset-auto lg:w-[360px] shrink-0 shadow-2xl lg:shadow-none">
              <SkinGalleryPanel
                activeSkinId={skinId}
                activeBackdropId={backdropId}
                playerScale={playerScale}
                onSelectSkin={(id) => {
                  setSkinId(id);
                  const chosen = WINAMP_SKINS.find((s) => s.id === id);
                  if (chosen) flashToast(`Skin applicata: ${chosen.name}`);
                }}
                onSelectBackdrop={setBackdropId}
                onChangeScale={setPlayerScale}
                onClose={() => setShowSkinPanel(false)}
              />
            </div>
          </>
        )}
      </div>

      {/* MODALS */}
      {trackInfoTarget && (
        <TrackInfoModal
          track={trackInfoTarget}
          canWriteToMp3={
            (trackInfoTarget.sourceType === 'file' && Boolean(trackInfoTarget.url)) ||
            trackInfoTarget.id.startsWith('android-media-')
          }
          onSave={(updated) => {
            void handleSaveTrackTags(updated, false);
          }}
          onSaveAndDownload={(updated) => {
            void handleSaveTrackTags(updated, true);
          }}
          onClose={() => setTrackInfoTargetId(null)}
        />
      )}

      {showAddUrlModal && (
        <AddUrlModal
          onAdd={(url, title) => {
            const newTrack: Track = {
              id: `url-${Date.now()}`,
              artist: 'Web Stream',
              title,
              album: 'URL Online',
              year: String(new Date().getFullYear()),
              genre: 'Stream',
              duration: 180,
              bitrate: 128,
              sampleRate: 44,
              channels: 'STEREO',
              sourceType: 'url',
              url,
              fileName: url,
            };
            setTracks((prev) => [...prev, newTrack]);
            void playTrackById(newTrack.id);
          }}
          onClose={() => setShowAddUrlModal(false)}
        />
      )}

      {showSavedPlaylistsModal && (
        <SavedPlaylistsModal
          savedPlaylists={savedPlaylists}
          storedAudioFiles={storedAudioFiles}
          currentTracksCount={tracks.length}
          onSaveCurrentPlaylist={(name) => void handleSaveNamedPlaylist(name)}
          onLoadSavedPlaylist={(pl) => void handleLoadSavedPlaylist(pl)}
          onDeleteSavedPlaylist={(id) => void handleDeleteSavedPlaylist(id)}
          onLoadAllStoredMp3s={() => void handleLoadAllStoredMp3s()}
          onAddStoredMp3ToPlaylist={(rec) => void handleAddStoredMp3ToPlaylist(rec)}
          onDeleteStoredMp3={(id) => void handleDeleteStoredMp3(id)}
          onUploadNewFiles={() => fileInputRef.current?.click()}
          onImportM3uFile={(f) => void handleImportM3u(f)}
          onClose={() => setShowSavedPlaylistsModal(false)}
        />
      )}

      {exportM3uContent !== null && (
        <ExportM3uModal
          m3uContent={exportM3uContent}
          onClose={() => setExportM3uContent(null)}
        />
      )}

      {showAboutModal && <AboutModal onClose={() => setShowAboutModal(false)} />}
    </div>
  );
}
