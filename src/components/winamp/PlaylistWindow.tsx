import React, { useRef, useState } from 'react';
import { SkinDefinition, Track } from '../../types/winamp';

interface PlaylistWindowProps {
  skin: SkinDefinition;
  tracks: Track[];
  currentTrackId: string | null;
  selectedTrackIds: string[];
  currentTime: number;
  shaded: boolean;
  height: number;
  onStartDrag: (e: React.PointerEvent) => void;
  onResizeHeight: (newHeight: number) => void;
  onSelectTrack: (id: string, multi: boolean) => void;
  onPlayTrack: (id: string) => void;
  onReorderTracks: (fromIndex: number, toIndex: number) => void;
  onDropFiles: (files: FileList) => void;
  onAddFilesClick: () => void;
  onAddUrlClick: () => void;
  onRestoreDemoClick: () => void;
  onRemoveSelected: () => void;
  onCropSelected: () => void;
  onClearPlaylist: () => void;
  onSelectAll: () => void;
  onSelectNone: () => void;
  onInvertSelection: () => void;
  onSortByTitle: () => void;
  onSortByDuration: () => void;
  onReverseList: () => void;
  onRandomizeList: () => void;
  onOpenTrackInfo: () => void;
  onImportM3u: (file: File) => void;
  onExportM3u: () => void;
  onOpenSavedPlaylists: () => void;
  onPrev: () => void;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onNext: () => void;
  onToggleShade: () => void;
  onClose: () => void;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

type PlMenuType = 'add' | 'rem' | 'sel' | 'misc' | 'list' | null;

export const PlaylistWindow: React.FC<PlaylistWindowProps> = ({
  skin,
  tracks,
  currentTrackId,
  selectedTrackIds,
  currentTime,
  shaded,
  height,
  onStartDrag,
  onResizeHeight,
  onSelectTrack,
  onPlayTrack,
  onReorderTracks,
  onDropFiles,
  onAddFilesClick,
  onAddUrlClick,
  onRestoreDemoClick,
  onRemoveSelected,
  onCropSelected,
  onClearPlaylist,
  onSelectAll,
  onSelectNone,
  onInvertSelection,
  onSortByTitle,
  onSortByDuration,
  onReverseList,
  onRandomizeList,
  onOpenTrackInfo,
  onImportM3u,
  onExportM3u,
  onOpenSavedPlaylists,
  onPrev,
  onPlay,
  onPause,
  onStop,
  onNext,
  onToggleShade,
  onClose,
}) => {
  const [openMenu, setOpenMenu] = useState<PlMenuType>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [fileDragOver, setFileDragOver] = useState(false);
  const m3uInputRef = useRef<HTMLInputElement | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!openMenu) return;
    const handleOutside = (e: PointerEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [openMenu]);

  const isRounded = skin.chromeStyle === 'modern-rounded';

  const totalSeconds = tracks.reduce((acc, t) => acc + (t.duration || 0), 0);
  const activeTrack = tracks.find((t) => t.id === currentTrackId) ?? tracks[0] ?? null;

  const handleResizePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    const startY = e.clientY;
    const startH = height;
    const onMove = (ev: PointerEvent) => {
      const nextH = Math.max(116, Math.min(560, startH + (ev.clientY - startY)));
      onResizeHeight(nextH);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      className="winamp-window relative select-none flex flex-col"
      style={{
        width: 275,
        height: shaded ? 16 : height,
        background: skin.plFooterBg,
        border: `1px solid ${skin.chassisBorderOuter}`,
        borderRadius: isRounded ? 6 : 1,
        boxShadow: `${skin.chassisShadow}, inset 1px 1px 0 ${skin.chassisBorderInner}`,
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setFileDragOver(true);
        }
      }}
      onDragLeave={() => setFileDragOver(false)}
      onDrop={(e) => {
        setFileDragOver(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          onDropFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Hidden M3U / PLS file loader */}
      <input
        ref={m3uInputRef}
        type="file"
        accept=".m3u,.m3u8,.pls,audio/x-mpegurl,application/vnd.apple.mpegurl,audio/mpegurl,audio/x-scpls,text/plain"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportM3u(f);
          e.target.value = '';
        }}
      />

      {/* PLAYLIST TITLEBAR */}
      <div
        onPointerDown={onStartDrag}
        onDoubleClick={onToggleShade}
        className="flex items-center justify-between px-1.5 cursor-grab active:cursor-grabbing shrink-0 touch-none"
        style={{
          height: 15,
          background: skin.titlebarBg,
          borderTopLeftRadius: isRounded ? 5 : 0,
          borderTopRightRadius: isRounded ? 5 : 0,
          borderBottom: `1px solid ${skin.chassisBorderOuter}`,
        }}
      >
        <div className="flex-1 mr-1.5 flex flex-col gap-[2px] opacity-75">
          <div className="h-[1px]" style={{ background: skin.titlebarLinesColor }} />
          <div className="h-[1px]" style={{ background: skin.titlebarLinesColor }} />
        </div>

        <span
          className="font-winamp-pixel text-[8.5px] tracking-[0.14em] font-bold leading-none shrink-0"
          style={{ color: skin.titlebarText }}
        >
          {shaded && activeTrack
            ? `${activeTrack.artist} - ${activeTrack.title}`.slice(0, 26)
            : 'PLAYLIST'}
        </span>

        <div className="flex-1 ml-1.5 flex flex-col gap-[2px] opacity-75">
          <div className="h-[1px]" style={{ background: skin.titlebarLinesColor }} />
          <div className="h-[1px]" style={{ background: skin.titlebarLinesColor }} />
        </div>

        <div className="flex items-center gap-[2px] ml-1 shrink-0" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={onToggleShade}
            title="Windowshade Playlist"
            className="w-[10px] h-[10px] flex items-center justify-center text-[7px] font-bold cursor-pointer"
            style={{
              background: skin.titlebarBtnBg,
              color: skin.titlebarBtnText,
              border: `1px solid ${skin.chassisBorderOuter}`,
              borderRadius: isRounded ? 2 : 0,
            }}
          >
            ▭
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Chiudi Playlist"
            className="w-[10px] h-[10px] flex items-center justify-center text-[7px] font-bold cursor-pointer"
            style={{
              background: skin.titlebarBtnBg,
              color: skin.titlebarBtnText,
              border: `1px solid ${skin.chassisBorderOuter}`,
              borderRadius: isRounded ? 2 : 0,
            }}
          >
            ×
          </button>
        </div>
      </div>

      {/* PLAYLIST CONTENT & FOOTER */}
      {!shaded && (
        <>
          {/* Track List Screen */}
          <div className="flex-1 min-h-0 px-[5px] pt-[4px] flex">
            <div
              className="flex-1 overflow-y-auto custom-scrollbar relative"
              style={{
                background: skin.plBg,
                border: `1px solid ${skin.lcdBorder}`,
                boxShadow: 'inset 1px 1px 3px rgba(0,0,0,0.75)',
              }}
            >
              {fileDragOver && (
                <div className="absolute inset-0 z-20 bg-blue-600/85 flex items-center justify-center text-white text-[11px] font-medium px-3 text-center">
                  Rilascia qui i file audio MP3 / WAV / OGG
                </div>
              )}

              {tracks.length === 0 ? (
                <div
                  className="h-full flex flex-col items-center justify-center gap-1.5 px-3 text-center"
                  style={{ color: skin.plText }}
                >
                  <span className="font-winamp-mono text-[10px]">Playlist vuota</span>
                  <button
                    type="button"
                    onClick={onAddFilesClick}
                    className="text-[10px] underline cursor-pointer"
                    style={{ color: skin.plCurrentText }}
                  >
                    + Carica MP3 o trascina file qui
                  </button>
                </div>
              ) : (
                <div className="py-[2px]">
                  {tracks.map((track, idx) => {
                    const isCurrent = track.id === currentTrackId;
                    const isSelected = selectedTrackIds.includes(track.id);
                    return (
                      <div
                        key={track.id}
                        draggable
                        onDragStart={() => setDragIndex(idx)}
                        onDragOver={(e) => {
                          e.preventDefault();
                        }}
                        onDrop={(e) => {
                          if (dragIndex !== null && dragIndex !== idx) {
                            e.preventDefault();
                            onReorderTracks(dragIndex, idx);
                            setDragIndex(null);
                          }
                        }}
                        onClick={(e) => onSelectTrack(track.id, e.ctrlKey || e.metaKey || e.shiftKey)}
                        onDoubleClick={() => onPlayTrack(track.id)}
                        className="flex items-center justify-between gap-2 px-[5px] py-[1.5px] cursor-pointer text-[10px] leading-[13px] font-sans"
                        style={{
                          background: isSelected ? skin.plSelectedBg : 'transparent',
                          color: isSelected
                            ? skin.plSelectedText
                            : isCurrent
                              ? skin.plCurrentText
                              : skin.plText,
                          fontWeight: isCurrent ? 600 : 400,
                        }}
                      >
                        <span className="truncate">
                          {idx + 1}. {track.artist} - {track.title}
                        </span>
                        <span className="font-winamp-mono text-[9.5px] shrink-0">
                          {formatDuration(track.duration)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* BOTTOM PLAYLIST TOOLBAR (exact screenshot layout!) */}
          <div
            ref={menuContainerRef}
            className="relative flex items-center justify-between px-[6px] py-[5px] gap-1 shrink-0"
            style={{ height: 34 }}
          >
            {/* 4 Classic Action Buttons: +  -  SEL  MISC */}
            <div className="flex items-center gap-[4px]">
              {[
                { id: 'add' as const, label: '+', title: 'Aggiungi file o URL alla playlist' },
                { id: 'rem' as const, label: '−', title: 'Rimuovi brani dalla playlist' },
                { id: 'sel' as const, label: '≡', title: 'Selezione brani' },
                { id: 'misc' as const, label: '✳', title: 'Ordina e opzioni brani' },
              ].map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === btn.id ? null : btn.id))}
                  title={btn.title}
                  className="winamp-btn-classic flex items-center justify-center font-bold text-[10px] cursor-pointer"
                  style={{
                    width: 21,
                    height: 19,
                    borderRadius: isRounded ? '9999px' : 1,
                    background: openMenu === btn.id ? skin.btnActiveBg : skin.btnBg,
                    color: openMenu === btn.id ? skin.btnActiveText : skin.btnText,
                    border: `1px solid ${skin.btnBorder}`,
                    boxShadow: '0 1px 2px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.6)',
                  }}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            {/* Center-Right Mini LCD Footer Box: Total Time + Micro Transport + Current Clock */}
            <div
              className="flex flex-col justify-between px-1.5 py-[2px] flex-1 max-w-[108px]"
              style={{
                height: 24,
                background: skin.lcdBg,
                border: `1px solid ${skin.lcdBorder}`,
                borderRadius: isRounded ? 5 : 0,
                boxShadow: 'inset 1px 1px 2px rgba(0,0,0,0.8)',
              }}
            >
              <div className="flex items-center justify-between font-winamp-pixel text-[7px] leading-none" style={{ color: skin.lcdTextColor }}>
                <span>
                  {formatDuration(activeTrack?.duration ?? 0)}/{formatDuration(totalSeconds)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-[3px] text-[7px] leading-none" style={{ color: skin.lcdTextColor }}>
                  <button type="button" onClick={onPrev} title="Precedente" className="cursor-pointer hover:brightness-125">|&lt;</button>
                  <button type="button" onClick={onPlay} title="Play" className="cursor-pointer hover:brightness-125">▶</button>
                  <button type="button" onClick={onPause} title="Pausa" className="cursor-pointer hover:brightness-125">❚❚</button>
                  <button type="button" onClick={onStop} title="Stop" className="cursor-pointer hover:brightness-125">■</button>
                  <button type="button" onClick={onNext} title="Successivo" className="cursor-pointer hover:brightness-125">&gt;|</button>
                </div>
                <span className="font-winamp-pixel text-[7px] leading-none" style={{ color: skin.lcdDigitColor }}>
                  {String(Math.floor(currentTime / 60)).padStart(2, '0')}:
                  {String(Math.floor(currentTime % 60)).padStart(2, '0')}
                </span>
              </div>
            </div>

            {/* LIST OPTS (Folder) + Resize Handle */}
            <div className="flex items-center gap-[3px]">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'list' ? null : 'list'))}
                title="Opzioni Playlist (Carica / Salva .M3U)"
                className="winamp-btn-classic flex items-center justify-center text-[10px] cursor-pointer"
                style={{
                  width: 22,
                  height: 19,
                  borderRadius: isRounded ? 7 : 1,
                  background: openMenu === 'list' ? skin.btnActiveBg : skin.btnBg,
                  color: openMenu === 'list' ? skin.btnActiveText : skin.btnText,
                  border: `1px solid ${skin.btnBorder}`,
                  boxShadow: '0 1px 2px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.6)',
                }}
              >
                ❐
              </button>

              {/* Vertical Resize Grip */}
              <div
                onPointerDown={handleResizePointerDown}
                title="Trascina per ridimensionare la Playlist"
                className="w-[10px] h-[19px] flex flex-col items-center justify-center cursor-ns-resize text-[6px] leading-[6px] opacity-80 hover:opacity-100 touch-none"
                style={{ color: skin.btnText }}
              >
                <span>▲</span>
                <span>▼</span>
              </div>
            </div>

            {/* Popover Menus for +, -, SEL, MISC, LIST */}
            {openMenu && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute bottom-[32px] z-50 w-48 py-1 text-[11px] font-sans border shadow-2xl"
                style={{
                  left: openMenu === 'list' ? 'auto' : 6,
                  right: openMenu === 'list' ? 6 : 'auto',
                  background: '#161c28',
                  borderColor: '#475569',
                  color: '#f1f5f9',
                }}
              >
                {openMenu === 'add' && (
                  <>
                    <button onClick={() => { setOpenMenu(null); onAddFilesClick(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
                      Aggiungi File Audio (MP3/WAV)...
                    </button>
                    <button onClick={() => { setOpenMenu(null); onAddUrlClick(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
                      Aggiungi URL / Stream...
                    </button>
                    <div className="my-0.5 border-t border-slate-700" />
                    <button onClick={() => { setOpenMenu(null); onRestoreDemoClick(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
                      Ripristina Playlist Demo 1999
                    </button>
                  </>
                )}

                {openMenu === 'rem' && (
                  <>
                    <button onClick={() => { setOpenMenu(null); onRemoveSelected(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
                      Rimuovi Selezionati (Canc)
                    </button>
                    <button onClick={() => { setOpenMenu(null); onCropSelected(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
                      Mantieni Solo Selezionati
                    </button>
                    <div className="my-0.5 border-t border-slate-700" />
                    <button onClick={() => { setOpenMenu(null); onClearPlaylist(); }} className="w-full text-left px-2.5 py-1 hover:bg-red-600 cursor-pointer">
                      Svuota Intera Playlist
                    </button>
                  </>
                )}

                {openMenu === 'sel' && (
                  <>
                    <button onClick={() => { setOpenMenu(null); onSelectAll(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
                      Seleziona Tutti (Ctrl+A)
                    </button>
                    <button onClick={() => { setOpenMenu(null); onSelectNone(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
                      Deseleziona Tutti
                    </button>
                    <button onClick={() => { setOpenMenu(null); onInvertSelection(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
                      Inverti Selezione
                    </button>
                  </>
                )}

                {openMenu === 'misc' && (
                  <>
                    <button onClick={() => { setOpenMenu(null); onSortByTitle(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
                      Ordina per Titolo (A-Z)
                    </button>
                    <button onClick={() => { setOpenMenu(null); onSortByDuration(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
                      Ordina per Durata
                    </button>
                    <button onClick={() => { setOpenMenu(null); onReverseList(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
                      Inverti Ordine Lista
                    </button>
                    <button onClick={() => { setOpenMenu(null); onRandomizeList(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
                      Mescola Lista
                    </button>
                    <div className="my-0.5 border-t border-slate-700" />
                    <button onClick={() => { setOpenMenu(null); onOpenTrackInfo(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
                      Modifica Tag ID3 / Info File
                    </button>
                  </>
                )}

                {openMenu === 'list' && (
                  <>
                    <button
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenSavedPlaylists();
                      }}
                      className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer font-medium text-sky-300"
                    >
                      Playlist Salvate &amp; MP3...
                    </button>
                    <div className="my-0.5 border-t border-slate-700" />
                    <button
                      onClick={() => {
                        setOpenMenu(null);
                        m3uInputRef.current?.click();
                      }}
                      className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer"
                    >
                      Carica File .M3U...
                    </button>
                    <button onClick={() => { setOpenMenu(null); onExportM3u(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
                      Esporta File .M3U
                    </button>
                    <div className="my-0.5 border-t border-slate-700" />
                    <button onClick={() => { setOpenMenu(null); onClearPlaylist(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
                      Nuova Playlist
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
