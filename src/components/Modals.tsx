import React, { useEffect, useMemo, useState } from 'react';
import { SavedPlaylistRecord, StoredAudioRecord } from '../storage/audioDb';
import { Track } from '../types/winamp';
import { FolderOpen, Music, Plus, Trash2, X } from 'lucide-react';

function useEscapeClose(onClose: () => void) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);
}

interface ModalShellProps {
  title: string;
  maxWidthClass?: string;
  onClose: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({
  title,
  maxWidthClass = 'max-w-md',
  onClose,
  footer,
  children,
}) => {
  useEscapeClose(onClose);

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${maxWidthClass} max-h-[85dvh] flex flex-col bg-[#161c29] border border-slate-700 rounded-xl shadow-2xl overflow-hidden text-slate-100`}
      >
        {/* Sticky Header — always visible on mobile */}
        <div className="px-4 sm:px-5 py-3 bg-[#0f141f] border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <h3 className="text-sm font-semibold text-white truncate">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi finestra"
            className="w-9 h-9 -mr-1.5 flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 sm:p-5">
          {children}
        </div>

        {/* Sticky Footer */}
        {footer && (
          <div className="px-4 sm:px-5 py-3 bg-[#0f141f] border-t border-slate-800 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

interface TrackInfoModalProps {
  track: Track | null;
  onSave: (updated: Track) => void;
  onClose: () => void;
}

export const TrackInfoModal: React.FC<TrackInfoModalProps> = ({ track, onSave, onClose }) => {
  const [title, setTitle] = useState(track?.title ?? '');
  const [artist, setArtist] = useState(track?.artist ?? '');
  const [album, setAlbum] = useState(track?.album ?? '');
  const [year, setYear] = useState(track?.year ?? '');
  const [genre, setGenre] = useState(track?.genre ?? '');

  if (!track) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...track,
      title: title.trim() || track.title,
      artist: artist.trim() || track.artist,
      album: album.trim(),
      year: year.trim(),
      genre: genre.trim(),
    });
    onClose();
  };

  return (
    <ModalShell
      title="Informazioni File & Tag ID3v2"
      onClose={onClose}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 rounded-lg cursor-pointer"
          >
            Annulla
          </button>
          <button
            type="submit"
            form="track-info-form"
            className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
          >
            Salva Tag
          </button>
        </div>
      }
    >
      <form id="track-info-form" onSubmit={handleSubmit} className="space-y-3.5 text-sm">
        <div className="text-xs text-slate-400 font-winamp-mono bg-slate-900/80 border border-slate-800 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
          <span className="truncate">{track.fileName || track.url || 'audio_track.mp3'}</span>
          <span className="shrink-0">
            {track.bitrate} kbps · {track.sampleRate} kHz
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3">
          <label className="block">
            <span className="text-xs text-slate-400 block mb-1">Titolo</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:border-blue-500 outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs text-slate-400 block mb-1">Artista</span>
            <input
              type="text"
              value={artist}
              onChange={(e) => setArtist(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:border-blue-500 outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs text-slate-400 block mb-1">Album</span>
            <input
              type="text"
              value={album}
              onChange={(e) => setAlbum(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:border-blue-500 outline-none"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs text-slate-400 block mb-1">Anno</span>
              <input
                type="text"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:border-blue-500 outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-400 block mb-1">Genere</span>
              <input
                type="text"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:border-blue-500 outline-none"
              />
            </label>
          </div>
        </div>
      </form>
    </ModalShell>
  );
};

interface AddUrlModalProps {
  onAdd: (url: string, title: string) => void;
  onClose: () => void;
}

export const AddUrlModal: React.FC<AddUrlModalProps> = ({ onAdd, onClose }) => {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    onAdd(url.trim(), title.trim() || 'Stream Audio Online');
    onClose();
  };

  return (
    <ModalShell
      title="Apri URL Audio / Stream"
      onClose={onClose}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 rounded-lg cursor-pointer"
          >
            Annulla
          </button>
          <button
            type="submit"
            form="add-url-form"
            className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
          >
            Aggiungi alla Playlist
          </button>
        </div>
      }
    >
      <form id="add-url-form" onSubmit={handleSubmit} className="space-y-3.5">
        <p className="text-xs text-slate-400 leading-relaxed">
          Inserisci l’indirizzo diretto di un file audio (.mp3, .ogg, .wav) o di uno stream radio web compatibile.
        </p>
        <label className="block">
          <span className="text-xs text-slate-400 block mb-1">URL Audio</span>
          <input
            type="url"
            required
            autoFocus
            placeholder="https://esempio.com/brano.mp3"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:border-blue-500 outline-none"
          />
        </label>
        <label className="block">
          <span className="text-xs text-slate-400 block mb-1">Titolo (opzionale)</span>
          <input
            type="text"
            placeholder="Web Radio 90s"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:border-blue-500 outline-none"
          />
        </label>
      </form>
    </ModalShell>
  );
};

interface SavedPlaylistsModalProps {
  savedPlaylists: SavedPlaylistRecord[];
  storedAudioFiles: StoredAudioRecord[];
  currentTracksCount: number;
  onSaveCurrentPlaylist: (name: string) => void;
  onLoadSavedPlaylist: (playlist: SavedPlaylistRecord) => void;
  onDeleteSavedPlaylist: (id: string) => void;
  onLoadAllStoredMp3s: () => void;
  onAddStoredMp3ToPlaylist: (record: StoredAudioRecord) => void;
  onDeleteStoredMp3: (id: string) => void;
  onUploadNewFiles: () => void;
  onImportM3uFile?: (file: File) => void;
  onClose: () => void;
}

export const SavedPlaylistsModal: React.FC<SavedPlaylistsModalProps> = ({
  savedPlaylists,
  storedAudioFiles,
  currentTracksCount,
  onSaveCurrentPlaylist,
  onLoadSavedPlaylist,
  onDeleteSavedPlaylist,
  onLoadAllStoredMp3s,
  onAddStoredMp3ToPlaylist,
  onDeleteStoredMp3,
  onUploadNewFiles,
  onImportM3uFile,
  onClose,
}) => {
  const [tab, setTab] = useState<'playlists' | 'library'>('playlists');
  const [newName, setNewName] = useState('');
  const modalM3uInputRef = React.useRef<HTMLInputElement | null>(null);

  const sortedStored = [...storedAudioFiles].sort(
    (a, b) => (b.lastPlayedAt ?? b.savedAt) - (a.lastPlayedAt ?? a.savedAt)
  );

  return (
    <ModalShell
      title="Playlist Salvate & Libreria MP3"
      maxWidthClass="max-w-lg"
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onUploadNewFiles}
              className="px-3 py-2 text-xs font-medium text-blue-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
            >
              + Carica MP3
            </button>
            {onImportM3uFile && (
              <>
                <input
                  ref={modalM3uInputRef}
                  type="file"
                  accept=".m3u,.m3u8,.pls,audio/x-mpegurl,application/vnd.apple.mpegurl,audio/mpegurl,audio/x-scpls,text/plain"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      onImportM3uFile(f);
                      onClose();
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => modalM3uInputRef.current?.click()}
                  className="px-3 py-2 text-xs font-medium text-emerald-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
                >
                  Importa .M3U
                </button>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
          >
            Chiudi
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Segmented Tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
          <button
            type="button"
            onClick={() => setTab('playlists')}
            className={`py-2 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              tab === 'playlists' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Playlist Salvate ({savedPlaylists.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('library')}
            className={`py-2 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              tab === 'library' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            MP3 Salvati nel Browser ({storedAudioFiles.length})
          </button>
        </div>

        {tab === 'playlists' ? (
          <div className="space-y-4">
            {/* Save Current Playlist Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newName.trim() || currentTracksCount === 0) return;
                onSaveCurrentPlaylist(newName.trim());
                setNewName('');
              }}
              className="p-3.5 bg-slate-900/75 border border-slate-800 rounded-lg space-y-2.5"
            >
              <div className="text-xs font-medium text-slate-200">
                Salva la playlist attuale ({currentTracksCount} brani inclusi gli MP3 caricati)
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Es. Mix Anni 90, Palestra, Preferiti..."
                  className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-blue-500 outline-none"
                />
                <button
                  type="submit"
                  disabled={!newName.trim() || currentTracksCount === 0}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-40 rounded-lg shrink-0 cursor-pointer"
                >
                  Salva
                </button>
              </div>
            </form>

            {/* Saved Playlists List */}
            {savedPlaylists.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Nessuna playlist salvata. Carica i tuoi MP3 in Winamp e salva la tua prima playlist qui sopra: resterà pronta anche dopo aver chiuso il browser.
              </div>
            ) : (
              <div className="space-y-2">
                {savedPlaylists.map((pl) => {
                  const mp3Count = pl.tracks.filter((t) => t.sourceType === 'file').length;
                  return (
                    <div
                      key={pl.id}
                      className="flex items-center justify-between gap-3 p-3 bg-slate-900/60 border border-slate-800 rounded-lg"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-white truncate">{pl.name}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {pl.tracks.length} brani
                          {mp3Count > 0 ? ` · ${mp3Count} MP3 locali salvati` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onLoadSavedPlaylist(pl);
                            onClose();
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-md flex items-center gap-1 cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          Carica
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSavedPlaylist(pl.id)}
                          title="Elimina playlist"
                          className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
              <span>Tutti i file MP3/WAV caricati vengono salvati localmente nel browser.</span>
              {sortedStored.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onLoadAllStoredMp3s();
                    onClose();
                  }}
                  className="text-blue-400 hover:text-blue-300 font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Carica tutti
                </button>
              )}
            </div>

            {sortedStored.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Nessun MP3 caricato finora. Premi “Carica MP3” per aggiungere i tuoi file: resteranno salvati qui e ricaricati automaticamente alla riapertura di Winamp.
              </div>
            ) : (
              <div className="space-y-2">
                {sortedStored.map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between gap-3 p-2.5 bg-slate-900/60 border border-slate-800 rounded-lg"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Music className="w-4 h-4 text-blue-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-white truncate">
                          {rec.track.artist} - {rec.track.title}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {rec.track.fileName}
                          {rec.lastPlayedAt ? ' · Ascoltato di recente' : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onAddStoredMp3ToPlaylist(rec)}
                        title="Aggiungi alla playlist corrente"
                        className="p-1.5 text-blue-400 hover:text-white hover:bg-blue-600 rounded-md cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteStoredMp3(rec.id)}
                        title="Rimuovi dalla memoria browser"
                        className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </ModalShell>
  );
};

interface ExportM3uModalProps {
  m3uContent: string;
  onClose: () => void;
}

export const ExportM3uModal: React.FC<ExportM3uModalProps> = ({ m3uContent, onClose }) => {
  const [copied, setCopied] = useState(false);
  const [fileName, setFileName] = useState('winamp-playlist.m3u');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [blobUrl, setBlobUrl] = useState<string>('');

  const safeFileName = useMemo(() => {
    const cleaned = fileName.trim().replace(/[<>:"/\\|?*]+/g, '_') || 'winamp-playlist';
    return cleaned.toLowerCase().endsWith('.m3u') ? cleaned : `${cleaned}.m3u`;
  }, [fileName]);

  useEffect(() => {
    const blob = new Blob([m3uContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    setBlobUrl(url);
    return () => {
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    };
  }, [m3uContent]);

  const canUseSavePicker =
    typeof window !== 'undefined' &&
    'showSaveFilePicker' in window &&
    window.self === window.top;

  const canShareFile = useMemo(() => {
    if (typeof navigator === 'undefined' || !navigator.canShare) return false;
    try {
      const testFile = new File([m3uContent], safeFileName, { type: 'audio/x-mpegurl' });
      return navigator.canShare({ files: [testFile] });
    } catch {
      return false;
    }
  }, [m3uContent, safeFileName]);

  const handleSavePicker = async () => {
    try {
      const picker = (
        window as unknown as {
          showSaveFilePicker: (opts: unknown) => Promise<{
            createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
          }>;
        }
      ).showSaveFilePicker;
      const handle = await picker({
        suggestedName: safeFileName,
        types: [
          {
            description: 'Playlist Winamp (.m3u)',
            accept: { 'audio/x-mpegurl': ['.m3u'] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(m3uContent);
      await writable.close();
      setStatusMsg(`File salvato correttamente: ${safeFileName}`);
    } catch {
      // User cancelled or picker blocked
    }
  };

  const handleNativeShare = async () => {
    try {
      const file = new File([m3uContent], safeFileName, { type: 'audio/x-mpegurl' });
      await navigator.share({
        title: safeFileName,
        files: [file],
      });
      setStatusMsg('File condiviso / salvato.');
    } catch {
      // User cancelled
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(m3uContent);
      setCopied(true);
      setStatusMsg('Contenuto .M3U copiato negli appunti.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setStatusMsg('Seleziona il testo qui sopra e copialo manualmente.');
    }
  };

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  return (
    <ModalShell
      title="Esporta Playlist (.M3U)"
      maxWidthClass="max-w-lg"
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="px-3.5 py-2 text-xs font-medium text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
          >
            {copied ? 'Copiato!' : 'Copia testo'}
          </button>

          {canShareFile && (
            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="px-3.5 py-2 text-xs font-medium text-sky-200 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
            >
              Salva su Dispositivo
            </button>
          )}

          {canUseSavePicker && (
            <button
              type="button"
              onClick={() => void handleSavePicker()}
              className="px-3.5 py-2 text-xs font-medium text-sky-200 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
            >
              Scegli cartella...
            </button>
          )}

          {blobUrl && (
            <a
              href={blobUrl}
              download={safeFileName}
              onClick={(e) => {
                const androidBridge = (
                  window as unknown as {
                    AndroidWinamp?: { saveM3uFile?: (name: string, body: string) => boolean };
                  }
                ).AndroidWinamp;
                if (androidBridge?.saveM3uFile) {
                  e.preventDefault();
                  const ok = androidBridge.saveM3uFile(safeFileName, m3uContent);
                  setStatusMsg(
                    ok
                      ? `Salvato nella cartella Download del telefono: ${safeFileName}`
                      : 'Permesso di archiviazione richiesto per salvare il file.'
                  );
                } else {
                  setStatusMsg(`Download richiesto: ${safeFileName}`);
                }
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer inline-flex items-center"
            >
              Scarica {safeFileName}
            </a>
          )}
        </div>
      }
    >
      <div className="space-y-3">
        {isInIframe && (
          <div className="p-2.5 rounded-lg bg-amber-950/60 border border-amber-700/60 text-xs text-amber-200 leading-relaxed">
            Nota: dentro l’anteprima iframe di AI Studio il browser può bloccare i download nella cartella Download. Su <strong>Netlify</strong> o aprendo l’app in una scheda esterna il pulsante <strong>Scarica</strong> salva subito il file <code>.m3u</code> nei tuoi Download.
          </div>
        )}

        <label className="block">
          <span className="text-xs text-slate-400 block mb-1">Nome file playlist</span>
          <input
            type="text"
            value={fileName}
            onChange={(e) => setFileName(e.target.value)}
            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-blue-500 outline-none font-winamp-mono"
          />
        </label>

        <textarea
          readOnly
          value={m3uContent}
          rows={8}
          className="w-full bg-slate-950 border border-slate-800 rounded-lg p-3 font-winamp-mono text-[11px] text-emerald-400 outline-none resize-none"
        />

        {statusMsg && <p className="text-xs text-sky-300">{statusMsg}</p>}
      </div>
    </ModalShell>
  );
};

interface AboutModalProps {
  onClose: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ onClose }) => {
  const shortcuts = [
    ['Z / X / C / V / B', 'Precedente / Play / Pausa / Stop / Successivo'],
    ['L', 'Carica file audio (.mp3, .wav, .ogg, .flac)'],
    ['S / R', 'Attiva o disattiva Shuffle / Repeat'],
    ['↑ / ↓', 'Alza o abbassa il volume'],
    ['← / →', 'Avanza o riavvolgi di 5 secondi'],
    ['Alt + G / Alt + E', 'Mostra o nascondi Equalizzatore / Playlist'],
    ['Ctrl + D', 'Doppia dimensione (1× ↔ 2×)'],
    ['Doppio click titolo', 'Modalità Windowshade (barra compatta)'],
  ];

  return (
    <ModalShell
      title={
        typeof window !== 'undefined' &&
        Boolean((window as unknown as { AndroidWinamp?: unknown }).AndroidWinamp)
          ? 'Winamp — Info & Scorciatoie'
          : 'Winamp Online — Info & Scorciatoie'
      }
      maxWidthClass="max-w-lg"
      onClose={onClose}
      footer={
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
          >
            Chiudi
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="p-3.5 bg-slate-900/90 border border-slate-800 rounded-lg space-y-2">
          <p className="font-winamp-pixel text-xs text-amber-400">
            “It really whips the llama’s ass!”
          </p>
          <p className="text-xs text-slate-300 leading-relaxed">
            Motore Web Audio API con equalizzatore reale a 10 bande (60 Hz – 16 kHz), preamp, bilanciamento stereo, spettro FFT in tempo reale, finestre trascinabili con aggancio magnetico, salvataggio permanente dei tuoi MP3 e playlist nel browser (IndexedDB), riproduzione in background e supporto file .M3U.
          </p>
          <div className="pt-2 border-t border-slate-800/90 text-xs font-medium text-slate-200">
            Un&apos;idea di Ray D -{' '}
            <a
              href="https://www.mrrearm.it"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sky-400 hover:text-sky-300 underline underline-offset-2"
            >
              www.mrrearm.it
            </a>
          </div>
        </div>

        <div>
          <h4 className="text-xs font-semibold text-slate-300 mb-2">Scorciatoie classiche da tastiera</h4>
          <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-lg overflow-hidden text-xs">
            {shortcuts.map(([keys, desc]) => (
              <div key={keys} className="flex items-center justify-between gap-3 px-3 py-2 bg-slate-900/40">
                <span className="font-winamp-mono text-sky-400 shrink-0">{keys}</span>
                <span className="text-slate-300 text-right">{desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

export interface M3uRelinkModalProps {
  fileName: string;
  totalEntries: number;
  matchedCount: number;
  missingNames: string[];
  busy?: boolean;
  onSelectFiles: (files: FileList) => void;
  onUseMatchedOnly?: () => void;
  onClose: () => void;
}

export const M3uRelinkModal: React.FC<M3uRelinkModalProps> = ({
  fileName,
  totalEntries,
  matchedCount,
  missingNames,
  busy = false,
  onSelectFiles,
  onUseMatchedOnly,
  onClose,
}) => {
  const folderInputRef = React.useRef<HTMLInputElement | null>(null);
  const filesInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    const el = folderInputRef.current;
    if (el) {
      el.setAttribute('webkitdirectory', '');
      el.setAttribute('directory', '');
    }
  }, []);

  return (
    <ModalShell
      title={`Collega brani di ${fileName}`}
      maxWidthClass="max-w-lg"
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          {matchedCount > 0 && onUseMatchedOnly ? (
            <button
              type="button"
              disabled={busy}
              onClick={onUseMatchedOnly}
              className="px-3 py-2 text-xs font-medium text-emerald-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer disabled:opacity-50"
            >
              Usa subito i {matchedCount} trovati
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer disabled:opacity-50"
          >
            Chiudi
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="p-3 bg-slate-900/80 border border-slate-800 rounded-lg text-xs text-slate-300 leading-relaxed space-y-1.5">
          <p className="font-semibold text-white">
            Riconosciuti {totalEntries} brani nella playlist ({matchedCount} già collegati, {missingNames.length} da collegare).
          </p>
          <p className="text-slate-400">
            Sul web i browser non possono leggere automaticamente i vecchi percorsi sul disco senza il tuo permesso: seleziona una volta la <strong className="text-slate-200">cartella con gli MP3</strong> (o i file MP3) e Winamp collegherà automaticamente solo i brani della playlist e la salverà per sempre.
          </p>
        </div>

        <input
          ref={folderInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onSelectFiles(e.target.files);
            }
            e.target.value = '';
          }}
        />
        <input
          ref={filesInputRef}
          type="file"
          multiple
          accept="audio/*,.mp3,.wav,.ogg,.flac,.m4a,.aac"
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onSelectFiles(e.target.files);
            }
            e.target.value = '';
          }}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => folderInputRef.current?.click()}
            className="px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <FolderOpen className="w-4 h-4" />
            <span>{busy ? 'Collegamento in corso...' : 'Seleziona Cartella Musica'}</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => filesInputRef.current?.click()}
            className="px-4 py-2.5 text-xs font-semibold text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Music className="w-4 h-4" />
            <span>Seleziona File MP3</span>
          </button>
        </div>

        {missingNames.length > 0 && (
          <div>
            <div className="text-[11px] font-medium text-slate-400 mb-1.5">
              Brani nella vecchia .M3U in attesa degli MP3 ({missingNames.length}):
            </div>
            <div className="max-h-40 overflow-y-auto custom-scrollbar bg-slate-950 border border-slate-800 rounded-lg divide-y divide-slate-800/70">
              {missingNames.slice(0, 60).map((name, idx) => (
                <div key={`${name}-${idx}`} className="px-3 py-1.5 text-[11px] text-amber-300/90 truncate font-winamp-mono">
                  {idx + 1}. {name}
                </div>
              ))}
              {missingNames.length > 60 && (
                <div className="px-3 py-1.5 text-[11px] text-slate-400">
                  ...e altri {missingNames.length - 60} brani
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};

