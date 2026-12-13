import React, { useState } from 'react';
import { DESKTOP_BACKDROPS, WINAMP_SKINS } from '../data/skins';
import { SkinCategory, SkinDefinition } from '../types/winamp';
import { Check, Monitor, X, ZoomIn } from 'lucide-react';

interface SkinGalleryPanelProps {
  activeSkinId: string;
  activeBackdropId: string;
  playerScale: number;
  onSelectSkin: (skinId: string) => void;
  onSelectBackdrop: (backdropId: string) => void;
  onChangeScale: (scale: number) => void;
  onClose?: () => void;
}

const CATEGORIES: { id: SkinCategory; label: string }[] = [
  { id: 'all', label: 'Tutte' },
  { id: 'official', label: 'Ufficiali' },
  { id: 'cult', label: 'Cult & Pop' },
  { id: 'hifi', label: 'Hi-Fi' },
  { id: 'scifi', label: 'Sci-Fi' },
  { id: 'retro-os', label: 'OS Retro' },
];

const SCALE_OPTIONS = [1, 1.25, 1.5, 1.75, 2];

/** Live miniature Winamp renderer so every skin shows its real chrome, LCD, spectrum & playlist */
const MiniSkinPreview: React.FC<{ skin: SkinDefinition }> = ({ skin }) => {
  const isRounded = skin.chromeStyle === 'modern-rounded';

  if (skin.previewImage) {
    return (
      <div
        className="w-full overflow-hidden bg-black/90 transition-transform duration-150"
        style={{
          border: `1px solid ${skin.chassisBorderOuter}`,
          borderRadius: isRounded ? 7 : 3,
        }}
      >
        <img
          src={skin.previewImage}
          alt={skin.name}
          loading="lazy"
          className="w-full h-[142px] object-cover object-top block"
          style={{ imageRendering: 'pixelated' }}
        />
      </div>
    );
  }

  return (
    <div
      className="w-full p-1.5 transition-transform duration-150"
      style={{
        background: skin.chassisBg,
        border: `1px solid ${skin.chassisBorderOuter}`,
        borderRadius: isRounded ? 7 : 2,
      }}
    >
      {/* Mini Titlebar */}
      <div
        className="h-2.5 px-1.5 flex items-center justify-between mb-1"
        style={{
          background: skin.titlebarBg,
          borderRadius: isRounded ? 4 : 0,
        }}
      >
        <span className="w-5 h-[1.5px] opacity-75" style={{ background: skin.titlebarLinesColor }} />
        <span className="font-winamp-pixel text-[6px] tracking-widest" style={{ color: skin.titlebarText }}>
          WINAMP
        </span>
        <span className="w-5 h-[1.5px] opacity-75" style={{ background: skin.titlebarLinesColor }} />
      </div>

      {/* Mini LCD */}
      <div
        className="h-9 px-1.5 py-1 flex items-center justify-between gap-2 mb-1"
        style={{
          background: skin.lcdBg,
          border: `1px solid ${skin.lcdBorder}`,
          borderRadius: isRounded ? 4 : 0,
        }}
      >
        <div className="flex flex-col justify-between h-full">
          <span
            className="font-winamp-pixel text-[9px] leading-none"
            style={{ color: skin.lcdDigitColor, textShadow: `0 0 4px ${skin.lcdDigitGlow}` }}
          >
            00:03
          </span>
          {/* Mini spectrum bars */}
          <div className="flex items-end gap-[2px] h-3">
            {[45, 85, 65, 95, 70, 50, 80, 40, 60, 35].map((pct, i) => (
              <div
                key={i}
                className="w-[3px]"
                style={{
                  height: `${pct}%`,
                  background: `linear-gradient(to top, ${skin.specLow}, ${skin.specMid}, ${skin.specHigh})`,
                }}
              />
            ))}
          </div>
        </div>

        <div className="flex-1 flex flex-col justify-between h-full min-w-0">
          <div className="font-winamp-pixel text-[6px] truncate" style={{ color: skin.lcdTextColor }}>
            1. DJ MIKE LLAMA
          </div>
          <div className="flex items-center justify-between">
            <span className="font-winamp-pixel text-[5.5px]" style={{ color: skin.lcdDigitColor }}>
              128 KBPS
            </span>
            <span
              className="font-winamp-pixel text-[5px] px-1"
              style={{
                background: skin.lcdBadgeActiveBg,
                color: skin.lcdBadgeActiveText,
              }}
            >
              STEREO
            </span>
          </div>
        </div>
      </div>

      {/* Mini Transport & EQ/PL preview */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1">
          {[0, 1, 2, 3, 4].map((b) => (
            <span
              key={b}
              className="w-3 h-2.5 block"
              style={{
                background: b === 1 ? skin.btnActiveBg : skin.btnBg,
                border: `1px solid ${skin.btnBorder}`,
                borderRadius: isRounded ? 99 : 1,
              }}
            />
          ))}
        </div>
        <div className="flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: skin.ledOnColor }} />
          <span className="w-4 h-2 block" style={{ background: skin.plBg, border: `1px solid ${skin.lcdBorder}` }} />
        </div>
      </div>
    </div>
  );
};

export const SkinGalleryPanel: React.FC<SkinGalleryPanelProps> = ({
  activeSkinId,
  activeBackdropId,
  playerScale,
  onSelectSkin,
  onSelectBackdrop,
  onChangeScale,
  onClose,
}) => {
  const [category, setCategory] = useState<SkinCategory>('all');

  const filteredSkins =
    category === 'all'
      ? WINAMP_SKINS
      : WINAMP_SKINS.filter((s) => s.category === category);

  return (
    <aside className="w-full h-full flex flex-col bg-[#111622] border-l border-slate-800/90 text-slate-100">
      {/* Panel Header */}
      <div className="px-5 pt-4 pb-4 border-b border-slate-800/80">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold tracking-tight text-white">
            Temi &amp; Skin Storiche ({WINAMP_SKINS.length})
          </h2>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi pannello skin"
              className="lg:hidden w-9 h-9 -mr-2 flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
        <p className="text-xs text-slate-400 mt-1 leading-relaxed">
          Applica all’istante le skin più celebri degli anni ’90 e 2000 senza interrompere la musica.
        </p>

        {/* Functional Category Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1 mt-3.5 p-1 bg-slate-900/90 rounded-lg border border-slate-800">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                category === cat.id
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Skin Cards */}
      <div className="flex-1 overflow-y-auto custom-scrollbar px-5 py-4 space-y-3.5">
        {filteredSkins.map((skin) => {
          const isActive = skin.id === activeSkinId;
          return (
            <button
              key={skin.id}
              type="button"
              onClick={() => onSelectSkin(skin.id)}
              className={`w-full text-left p-3 rounded-xl border transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-500 ${
                isActive
                  ? 'bg-slate-800/85 border-blue-500 shadow-lg shadow-blue-950/30'
                  : 'bg-slate-900/55 border-slate-800/90 hover:border-slate-600 hover:bg-slate-800/50'
              }`}
            >
              {/* Live Mini Winamp Chrome Preview */}
              <MiniSkinPreview skin={skin} />

              {/* Skin Title & Clean Unboxed Metadata */}
              <div className="mt-2.5 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate">
                    {skin.name}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5">
                    <span>{skin.year}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{skin.author}</span>
                  </div>
                </div>
                {isActive && (
                  <span className="flex items-center gap-1 text-[11px] font-medium text-blue-400 shrink-0 mt-0.5">
                    <Check className="w-3.5 h-3.5" />
                    Attiva
                  </span>
                )}
              </div>

              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                {skin.eraNote}
              </p>
            </button>
          );
        })}
      </div>

      {/* Desktop Environment Controls: Scale + Retro Desktop Wallpaper */}
      <div className="px-5 py-4 border-t border-slate-800/90 bg-[#0d121c] space-y-3.5">
        {/* Player Zoom Scale */}
        <div>
          <div className="flex items-center justify-between text-xs text-slate-300 mb-2">
            <span className="flex items-center gap-1.5 font-medium">
              <ZoomIn className="w-3.5 h-3.5 text-slate-400" />
              Scala Player
            </span>
            <span className="font-winamp-mono text-slate-400">{playerScale}×</span>
          </div>
          <div className="grid grid-cols-5 gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
            {SCALE_OPTIONS.map((sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => onChangeScale(sc)}
                className={`py-1 text-xs font-winamp-mono rounded transition-colors cursor-pointer ${
                  playerScale === sc
                    ? 'bg-blue-600 text-white font-semibold'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                {sc}×
              </button>
            ))}
          </div>
        </div>

        {/* Desktop Backdrop Selector */}
        <div>
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300 mb-2">
            <Monitor className="w-3.5 h-3.5 text-slate-400" />
            Sfondo Desktop
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {DESKTOP_BACKDROPS.map((bg) => {
              const selected = bg.id === activeBackdropId;
              return (
                <button
                  key={bg.id}
                  type="button"
                  onClick={() => onSelectBackdrop(bg.id)}
                  title={`${bg.name} (${bg.era})`}
                  className={`h-8 rounded-md border transition-all cursor-pointer ${
                    selected
                      ? 'border-blue-400 ring-2 ring-blue-500/40 scale-105'
                      : 'border-slate-700 hover:border-slate-500'
                  }`}
                  style={{ background: bg.cssBackground }}
                />
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
};
