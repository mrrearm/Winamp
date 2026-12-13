import React, { useEffect, useRef, useState } from 'react';
import { SkinDefinition, Track, VisualizerMode } from '../../types/winamp';
import { WinampAudioEngine } from '../../audio/WinampAudioEngine';

interface MainWindowProps {
  skin: SkinDefinition;
  engine: WinampAudioEngine | null;
  currentTrack: Track | null;
  trackIndex: number;
  playState: 'playing' | 'paused' | 'stopped';
  currentTime: number;
  duration: number;
  volume: number;
  balance: number;
  shuffle: boolean;
  repeat: boolean;
  showEq: boolean;
  showPl: boolean;
  showVis: boolean;
  alwaysOnTop: boolean;
  doubleSize: boolean;
  shaded: boolean;
  tickerOverride: string | null;
  visualizerMode: VisualizerMode;
  onStartDrag: (e: React.PointerEvent) => void;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onPrev: () => void;
  onNext: () => void;
  onEject: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (vol: number) => void;
  onBalanceChange: (bal: number) => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onToggleEq: () => void;
  onTogglePl: () => void;
  onToggleVis: () => void;
  onToggleAlwaysOnTop: () => void;
  onToggleDoubleSize: () => void;
  onToggleShade: () => void;
  onOpenOptions: () => void;
  onOpenTrackInfo: () => void;
  onOpenAbout: () => void;
  onResetDefaults: () => void;
  onCycleVisualizerMode: () => void;
  onTickerMessage: (msg: string | null) => void;
}

function formatClock(seconds: number): { mins: string; secs: string } {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return {
    mins: String(m).padStart(2, '0'),
    secs: String(s).padStart(2, '0'),
  };
}

export const MainWindow: React.FC<MainWindowProps> = ({
  skin,
  engine,
  currentTrack,
  trackIndex,
  playState,
  currentTime,
  duration,
  volume,
  balance,
  shuffle,
  repeat,
  showEq,
  showPl,
  showVis,
  alwaysOnTop,
  doubleSize,
  shaded,
  tickerOverride,
  visualizerMode,
  onStartDrag,
  onPlay,
  onPause,
  onStop,
  onPrev,
  onNext,
  onEject,
  onSeek,
  onVolumeChange,
  onBalanceChange,
  onToggleShuffle,
  onToggleRepeat,
  onToggleEq,
  onTogglePl,
  onToggleVis,
  onToggleAlwaysOnTop,
  onToggleDoubleSize,
  onToggleShade,
  onOpenOptions,
  onOpenTrackInfo,
  onOpenAbout,
  onResetDefaults,
  onCycleVisualizerMode,
  onTickerMessage,
}) => {
  const [timeRemainingMode, setTimeRemainingMode] = useState(false);
  const [draggingSeek, setDraggingSeek] = useState<number | null>(null);
  const [marqueeOffset, setMarqueeOffset] = useState(0);
  const [sysMenuOpen, setSysMenuOpen] = useState(false);

  const sysMenuRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!sysMenuOpen) return;
    const handleOutside = (e: PointerEvent) => {
      if (sysMenuRef.current && !sysMenuRef.current.contains(e.target as Node)) {
        setSysMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [sysMenuOpen]);
  const peaksRef = useRef<number[]>(new Array(19).fill(0));
  const seekTrackRef = useRef<HTMLDivElement | null>(null);
  const volTrackRef = useRef<HTMLDivElement | null>(null);
  const balTrackRef = useRef<HTMLDivElement | null>(null);

  const isRounded = skin.chromeStyle === 'modern-rounded';
  const isWin98 = skin.chromeStyle === 'win98-bevel';

  const effectiveDuration = duration || currentTrack?.duration || 0;
  const displayTime = draggingSeek !== null ? draggingSeek : currentTime;
  const clockSec = timeRemainingMode ? Math.max(0, effectiveDuration - displayTime) : displayTime;
  const { mins, secs } = formatClock(clockSec);

  const trackLabel = currentTrack
    ? `${trackIndex + 1}. ${currentTrack.artist.toUpperCase()} - ${currentTrack.title.toUpperCase()} (${Math.floor(effectiveDuration / 60)}:${String(Math.floor(effectiveDuration % 60)).padStart(2, '0')})  ***  `
    : 'WINAMP ONLINE — CARICA UN FILE MP3 O PREMI PLAY  ***  ';

  // Smooth retro pixel marquee scrolling
  useEffect(() => {
    if (tickerOverride) return;
    const id = window.setInterval(() => {
      setMarqueeOffset((prev) => (prev + 1) % Math.max(1, trackLabel.length));
    }, 240);
    return () => window.clearInterval(id);
  }, [trackLabel.length, tickerOverride]);

  const visibleTicker = tickerOverride
    ? tickerOverride
    : (trackLabel + trackLabel).slice(marqueeOffset, marqueeOffset + 28);

  // Live 60fps Mini Spectrum Analyzer / Oscilloscope on the LCD
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || shaded) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const bars = 19;

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      if (visualizerMode === 'off') {
        rafId = requestAnimationFrame(draw);
        return;
      }

      if (visualizerMode === 'spectrum') {
        const freq = engine?.getFrequencyData();
        const barW = 3;
        const gap = 1;
        for (let i = 0; i < bars; i++) {
          let val = 0;
          if (freq && playState === 'playing') {
            const binStart = Math.floor((i / bars) * (freq.length * 0.65));
            const binEnd = Math.max(binStart + 1, Math.floor(((i + 1) / bars) * (freq.length * 0.65)));
            let sum = 0;
            for (let b = binStart; b < binEnd; b++) sum += freq[b];
            val = sum / (binEnd - binStart) / 255;
          }

          const barHeight = Math.round(val * (h - 2));
          if (barHeight > peaksRef.current[i]) {
            peaksRef.current[i] = barHeight;
          } else {
            peaksRef.current[i] = Math.max(0, peaksRef.current[i] - 0.35);
          }

          const x = i * (barW + gap);
          // Draw authentic 2px segmented pixel bricks
          for (let y = 0; y < barHeight; y += 2) {
            const ratio = y / h;
            ctx.fillStyle =
              ratio > 0.72 ? skin.specHigh : ratio > 0.38 ? skin.specMid : skin.specLow;
            ctx.fillRect(x, h - y - 2, barW, 1);
          }

          // Falling peak dot
          const peakY = Math.round(peaksRef.current[i]);
          if (peakY >= 2) {
            ctx.fillStyle = skin.specPeak;
            ctx.fillRect(x, h - peakY - 1, barW, 1);
          }
        }
      } else if (visualizerMode === 'oscilloscope') {
        const wave = engine?.getTimeDomainData();
        ctx.strokeStyle = skin.oscColor;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        const len = wave ? wave.length : 64;
        for (let i = 0; i < w; i++) {
          const idx = Math.floor((i / w) * len);
          const sample = wave && playState === 'playing' ? (wave[idx] - 128) / 128 : 0;
          const y = h / 2 + sample * (h / 2 - 1);
          if (i === 0) ctx.moveTo(i, y);
          else ctx.lineTo(i, y);
        }
        ctx.stroke();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [engine, playState, skin, visualizerMode, shaded]);

  // Pointer drag helper for horizontal sliders
  const bindHorizontalSlider = (
    e: React.PointerEvent,
    trackEl: HTMLDivElement | null,
    onMove: (ratio: number) => void,
    onEnd?: (ratio: number) => void
  ) => {
    if (!trackEl) return;
    e.stopPropagation();
    const update = (clientX: number) => {
      const rect = trackEl.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      onMove(ratio);
      return ratio;
    };
    let lastRatio = update(e.clientX);
    const handleMove = (ev: PointerEvent) => {
      lastRatio = update(ev.clientX);
    };
    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      onEnd?.(lastRatio);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const seekPercent = effectiveDuration > 0 ? Math.min(1, displayTime / effectiveDuration) : 0;

  return (
    <div
      className="winamp-window relative select-none"
      style={{
        width: 275,
        height: shaded ? 16 : 116,
        background: skin.chassisBg,
        border: `1px solid ${skin.chassisBorderOuter}`,
        borderRadius: isRounded ? 8 : 1,
        boxShadow: `${skin.chassisShadow}, inset 1px 1px 0 ${skin.chassisBorderInner}`,
      }}
    >
      {/* TITLEBAR */}
      <div
        onPointerDown={onStartDrag}
        onDoubleClick={onToggleShade}
        className="flex items-center justify-between px-1.5 cursor-grab active:cursor-grabbing relative touch-none"
        style={{
          height: 15,
          background: skin.titlebarBg,
          borderTopLeftRadius: isRounded ? 7 : 0,
          borderTopRightRadius: isRounded ? 7 : 0,
          borderBottom: `1px solid ${skin.chassisBorderOuter}`,
        }}
      >
        {/* Left System Menu Button */}
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setSysMenuOpen((v) => !v)}
          title="Menu Winamp"
          className="w-[10px] h-[10px] flex items-center justify-center text-[7px] font-bold shrink-0 cursor-pointer"
          style={{
            background: skin.titlebarBtnBg,
            color: skin.titlebarBtnText,
            border: `1px solid ${skin.chassisBorderOuter}`,
            borderRadius: isRounded ? 2 : 0,
          }}
        >
          W
        </button>

        {/* Left Grip Bars */}
        <div className="flex-1 mx-1.5 flex flex-col gap-[2px] opacity-75">
          <div className="h-[1px]" style={{ background: skin.titlebarLinesColor }} />
          <div className="h-[1px]" style={{ background: skin.titlebarLinesColor }} />
        </div>

        {/* Center Title or Shaded Mini Controls */}
        {shaded ? (
          <div className="flex items-center gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
            <span className="font-winamp-pixel text-[8px]" style={{ color: skin.lcdDigitColor }}>
              {timeRemainingMode ? '-' : ''}
              {mins}:{secs}
            </span>
            <button onClick={onPrev} className="text-[8px] px-0.5 cursor-pointer" style={{ color: skin.titlebarText }} title="Precedente">|&lt;</button>
            <button onClick={onPlay} className="text-[8px] px-0.5 cursor-pointer" style={{ color: skin.titlebarText }} title="Play">&gt;</button>
            <button onClick={onPause} className="text-[8px] px-0.5 cursor-pointer" style={{ color: skin.titlebarText }} title="Pausa">||</button>
            <button onClick={onStop} className="text-[8px] px-0.5 cursor-pointer" style={{ color: skin.titlebarText }} title="Stop">■</button>
            <button onClick={onNext} className="text-[8px] px-0.5 cursor-pointer" style={{ color: skin.titlebarText }} title="Successivo">&gt;|</button>
          </div>
        ) : (
          <span
            className="font-winamp-pixel text-[9px] tracking-[0.12em] font-bold shrink-0 leading-none"
            style={{ color: skin.titlebarText, textShadow: '0 1px 1px rgba(0,0,0,0.75)' }}
          >
            {skin.titlebarLabel ?? 'WINAMP'}
          </span>
        )}

        {/* Right Grip Bars */}
        <div className="flex-1 mx-1.5 flex flex-col gap-[2px] opacity-75">
          <div className="h-[1px]" style={{ background: skin.titlebarLinesColor }} />
          <div className="h-[1px]" style={{ background: skin.titlebarLinesColor }} />
        </div>

        {/* Window Controls: Minimize / Shade / Close */}
        <div className="flex items-center gap-[2px] shrink-0" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={onToggleShade}
            title="Modalità Windowshade"
            className="w-[10px] h-[10px] flex items-center justify-center text-[7px] leading-none font-bold cursor-pointer"
            style={{
              background: skin.titlebarBtnBg,
              color: skin.titlebarBtnText,
              border: `1px solid ${skin.chassisBorderOuter}`,
              borderRadius: isRounded ? 2 : 0,
            }}
          >
            _
          </button>
          <button
            type="button"
            onClick={onToggleDoubleSize}
            title="Doppia Dimensione (Ctrl+D)"
            className="w-[10px] h-[10px] flex items-center justify-center text-[7px] leading-none font-bold cursor-pointer"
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
            onClick={onStop}
            title="Ferma Riproduzione"
            className="w-[10px] h-[10px] flex items-center justify-center text-[7px] leading-none font-bold cursor-pointer"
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

        {/* Classic Winamp System Dropdown Menu */}
        {sysMenuOpen && (
          <div
            ref={sysMenuRef}
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute left-1 top-[15px] z-50 w-44 py-1 text-[10px] shadow-xl border font-sans"
            style={{
              background: '#1e2430',
              borderColor: '#475569',
              color: '#f1f5f9',
            }}
          >
            <button onClick={() => { setSysMenuOpen(false); onOpenAbout(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
              Nullsoft Winamp...
            </button>
            <div className="my-0.5 border-t border-slate-700" />
            <button onClick={() => { setSysMenuOpen(false); onEject(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
              Apri File Audio... (L)
            </button>
            <button onClick={() => { setSysMenuOpen(false); onOpenTrackInfo(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
              Info File / Tag ID3 (Alt+3)
            </button>
            <div className="my-0.5 border-t border-slate-700" />
            <button onClick={() => { setSysMenuOpen(false); onToggleEq(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer flex justify-between">
              <span>Equalizzatore</span>
              <span>{showEq ? '✓' : ''}</span>
            </button>
            <button onClick={() => { setSysMenuOpen(false); onTogglePl(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer flex justify-between">
              <span>Playlist Editor</span>
              <span>{showPl ? '✓' : ''}</span>
            </button>
            <button onClick={() => { setSysMenuOpen(false); onToggleVis(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer flex justify-between">
              <span>Visualizzatore AVS</span>
              <span>{showVis ? '✓' : ''}</span>
            </button>
            <div className="my-0.5 border-t border-slate-700" />
            <button onClick={() => { setSysMenuOpen(false); onOpenOptions(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer">
              Seleziona Skin / Temi...
            </button>
            <button onClick={() => { setSysMenuOpen(false); onToggleDoubleSize(); }} className="w-full text-left px-2.5 py-1 hover:bg-blue-600 cursor-pointer flex justify-between">
              <span>Doppia Dimensione</span>
              <span>{doubleSize ? '✓' : ''}</span>
            </button>
            <div className="my-0.5 border-t border-slate-700" />
            <button onClick={() => { setSysMenuOpen(false); onResetDefaults(); }} className="w-full text-left px-2.5 py-1 hover:bg-red-600 text-red-300 hover:text-white cursor-pointer">
              Reimposta tutto
            </button>
          </div>
        )}
      </div>

      {/* Optional authentic skin artwork texture on chassis */}
      {!shaded && skin.artBgImage && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-0 overflow-hidden"
          style={{
            top: 15,
            backgroundImage: `url(${skin.artBgImage})`,
            backgroundSize: '275px 348px',
            backgroundPosition: '0 -15px',
            backgroundRepeat: 'no-repeat',
            opacity: skin.artBgOpacity ?? 0.25,
            imageRendering: 'pixelated',
            borderBottomLeftRadius: isRounded ? 7 : 0,
            borderBottomRightRadius: isRounded ? 7 : 0,
          }}
        />
      )}

      {/* MAIN BODY (hidden in windowshade mode) */}
      {!shaded && (
        <div className="relative z-10 px-[6px] pt-[4px] pb-[4px] flex flex-col justify-between" style={{ height: 100 }}>
          {/* TOP LCD + VOLUME/BALANCE/EQ/PL CLUSTER */}
          <div
            className="relative flex overflow-hidden"
            style={{
              height: 52,
              background: skin.lcdBg,
              border: `1px solid ${skin.lcdBorder}`,
              borderRadius: isRounded ? 5 : 0,
              boxShadow: 'inset 1px 1px 4px rgba(0,0,0,0.72)',
            }}
          >
            {/* Clutterbar (O A I D V) */}
            <div
              className="flex flex-col items-center justify-between py-[2px] px-[2px] shrink-0"
              style={{ width: 11, borderRight: '1px solid rgba(255,255,255,0.08)' }}
            >
              {[
                { key: 'O', title: 'Opzioni e Skin', active: false, onClick: onOpenOptions },
                { key: 'A', title: 'Sempre in primo piano', active: alwaysOnTop, onClick: onToggleAlwaysOnTop },
                { key: 'I', title: 'Informazioni Brano / ID3', active: false, onClick: onOpenTrackInfo },
                { key: 'D', title: 'Doppia Dimensione', active: doubleSize, onClick: onToggleDoubleSize },
                { key: 'V', title: 'Visualizzatore AVS / Milkdrop', active: showVis, onClick: onToggleVis },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={item.onClick}
                  title={item.title}
                  className="text-[6px] font-winamp-mono leading-none w-full text-center cursor-pointer hover:brightness-125"
                  style={{
                    color: item.active ? skin.lcdDigitColor : skin.lcdDimColor,
                    fontWeight: item.active ? 700 : 500,
                  }}
                >
                  {item.key}
                </button>
              ))}
            </div>

            {/* LEFT LCD: Play status + Digital Clock + Spectrum Analyzer */}
            <div className="flex flex-col justify-between px-1 py-1 shrink-0" style={{ width: 84 }}>
              <div className="flex items-center justify-between">
                {/* Status Play/Pause/Stop Icon */}
                <div className="w-[10px] flex items-center justify-center" title={playState}>
                  {playState === 'playing' && (
                    <span className="text-[8px] leading-none" style={{ color: skin.lcdDigitColor }}>
                      ▶
                    </span>
                  )}
                  {playState === 'paused' && (
                    <span className="text-[7px] leading-none font-bold" style={{ color: skin.lcdDigitColor }}>
                      ❚❚
                    </span>
                  )}
                  {playState === 'stopped' && (
                    <span className="text-[7px] leading-none" style={{ color: skin.lcdDimColor }}>
                      ■
                    </span>
                  )}
                </div>

                {/* Clickable Elapsed/Remaining LED Clock */}
                <button
                  type="button"
                  onClick={() => setTimeRemainingMode((v) => !v)}
                  title="Clicca per alternare tempo trascorso / rimanente"
                  className="font-winamp-pixel text-[14px] leading-none tracking-[0.03em] cursor-pointer"
                  style={{
                    color: skin.lcdDigitColor,
                    textShadow: `0 0 6px ${skin.lcdDigitGlow}`,
                  }}
                >
                  {timeRemainingMode ? '-' : ''}
                  {mins}:{secs}
                </button>
              </div>

              {/* Real-time Spectrum / Oscilloscope Canvas */}
              <canvas
                ref={canvasRef}
                width={76}
                height={18}
                onClick={onCycleVisualizerMode}
                title={`Visualizzatore: ${visualizerMode.toUpperCase()} (clicca per cambiare)`}
                className="cursor-pointer block mt-0.5"
              />
            </div>

            {/* RIGHT SIDE OF LCD: Marquee + Bitrate/Stereo + Curved Chassis Cutout for Vol/Bal/EQ/PL */}
            <div className="flex-1 flex flex-col justify-between min-w-0">
              {/* Top Marquee + Info Rows */}
              <div className="px-1 pt-[3px] pb-[1px]">
                {/* Scrolling Song Title Marquee */}
                <div
                  className="font-winamp-pixel text-[8px] leading-[11px] whitespace-nowrap overflow-hidden tracking-[0.02em]"
                  style={{ color: skin.lcdTextColor }}
                >
                  {visibleTicker}
                </div>

                {/* Bitrate + Sample Rate + MONO / STEREO */}
                <div className="flex items-center justify-between gap-1 mt-[2px]">
                  <div className="flex items-center gap-[3px] font-winamp-pixel text-[6px] leading-none whitespace-nowrap">
                    <span style={{ color: skin.lcdDigitColor }}>
                      {currentTrack?.bitrate ?? 128}
                    </span>
                    <span style={{ color: skin.lcdTextColor, opacity: 0.85 }}>KBPS</span>
                    <span style={{ color: skin.lcdDigitColor }}>
                      {currentTrack?.sampleRate ?? 44}
                    </span>
                    <span style={{ color: skin.lcdTextColor, opacity: 0.85 }}>KHZ</span>
                  </div>

                  <div className="flex items-center gap-[2px] font-winamp-pixel text-[6px] leading-none shrink-0">
                    <span
                      className="px-[2px] py-[1px]"
                      style={{
                        color: currentTrack?.channels === 'MONO' ? skin.lcdBadgeActiveText : skin.lcdDimColor,
                        background: currentTrack?.channels === 'MONO' ? skin.lcdBadgeActiveBg : 'transparent',
                      }}
                    >
                      MONO
                    </span>
                    <span
                      className="px-[2px] py-[1px]"
                      style={{
                        color: (currentTrack?.channels ?? 'STEREO') === 'STEREO' ? skin.lcdBadgeActiveText : skin.lcdDimColor,
                        background: (currentTrack?.channels ?? 'STEREO') === 'STEREO' ? skin.lcdBadgeActiveBg : 'transparent',
                        borderRadius: 1,
                      }}
                    >
                      STEREO
                    </span>
                  </div>
                </div>
              </div>

              {/* Sculpted Lower Cutout Tray: Volume + Balance + EQ + PL (matching screenshot!) */}
              <div
                className="flex items-center justify-between gap-1 px-1.5"
                style={{
                  height: 20,
                  background: skin.chassisSecondaryBg,
                  borderTopLeftRadius: isRounded ? 10 : 0,
                  borderTop: `1px solid ${skin.chassisBorderInner}`,
                  borderLeft: `1px solid ${skin.chassisBorderInner}`,
                }}
              >
                {/* Volume Slider */}
                <div
                  ref={volTrackRef}
                  onPointerDown={(e) =>
                    bindHorizontalSlider(
                      e,
                      volTrackRef.current,
                      (r) => {
                        onVolumeChange(r);
                        onTickerMessage(`VOLUME: ${Math.round(r * 100)}%`);
                      },
                      () => onTickerMessage(null)
                    )
                  }
                  title={`Volume: ${Math.round(volume * 100)}%`}
                  className="relative flex-1 h-[6px] cursor-pointer flex items-center touch-none"
                  style={{
                    minWidth: 50,
                    background: skin.sliderTrackBg,
                    borderRadius: isRounded ? 3 : 0,
                    boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.75)',
                  }}
                >
                  <div
                    className="h-full"
                    style={{
                      width: `${volume * 100}%`,
                      background: skin.sliderFillBg,
                      borderRadius: isRounded ? 3 : 0,
                    }}
                  />
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[12px] h-[9px]"
                    style={{
                      left: `${volume * 100}%`,
                      background: skin.sliderThumbBg,
                      border: `1px solid ${skin.sliderThumbBorder}`,
                      borderRadius: isRounded ? 4 : 1,
                      boxShadow: '0 1px 2px rgba(0,0,0,0.5)',
                    }}
                  />
                </div>

                {/* Balance Slider */}
                <div
                  ref={balTrackRef}
                  onPointerDown={(e) =>
                    bindHorizontalSlider(
                      e,
                      balTrackRef.current,
                      (r) => {
                        let bal = r * 2 - 1;
                        if (Math.abs(bal) < 0.08) bal = 0; // Authentic Winamp center snap!
                        onBalanceChange(bal);
                        const pct = Math.round(Math.abs(bal) * 100);
                        onTickerMessage(
                          bal === 0 ? 'BALANCE: CENTER' : `BALANCE: ${pct}% ${bal < 0 ? 'LEFT' : 'RIGHT'}`
                        );
                      },
                      () => onTickerMessage(null)
                    )
                  }
                  onDoubleClick={() => {
                    onBalanceChange(0);
                    onTickerMessage('BALANCE: CENTER');
                    window.setTimeout(() => onTickerMessage(null), 900);
                  }}
                  title="Bilanciamento Stereo (doppio click = centro)"
                  className="relative w-[34px] h-[6px] cursor-pointer flex items-center shrink-0 touch-none"
                  style={{
                    background: skin.sliderTrackBg,
                    borderRadius: isRounded ? 3 : 0,
                    boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.75)',
                  }}
                >
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[10px] h-[9px]"
                    style={{
                      left: `${((balance + 1) / 2) * 100}%`,
                      background: skin.sliderThumbBg,
                      border: `1px solid ${skin.sliderThumbBorder}`,
                      borderRadius: isRounded ? 4 : 1,
                      boxShadow: '0 1px 2px rgba(0,0,0,0.5)',
                    }}
                  />
                </div>

                {/* EQ & PL Toggle Buttons */}
                <div className="flex items-center gap-[3px] shrink-0">
                  <button
                    type="button"
                    onClick={onToggleEq}
                    title="Mostra/Nascondi Equalizzatore (Alt+G)"
                    className="winamp-btn-classic font-winamp-pixel text-[7px] px-[4px] h-[13px] flex items-center justify-center cursor-pointer"
                    style={{
                      background: showEq ? skin.btnActiveBg : skin.btnBg,
                      color: showEq ? skin.btnActiveText : skin.btnText,
                      border: `1px solid ${skin.btnBorder}`,
                      borderRadius: isRounded ? 5 : 1,
                    }}
                  >
                    EQ
                  </button>
                  <button
                    type="button"
                    onClick={onTogglePl}
                    title="Mostra/Nascondi Playlist (Alt+E)"
                    className="winamp-btn-classic font-winamp-pixel text-[7px] px-[4px] h-[13px] flex items-center justify-center cursor-pointer"
                    style={{
                      background: showPl ? skin.btnActiveBg : skin.btnBg,
                      color: showPl ? skin.btnActiveText : skin.btnText,
                      border: `1px solid ${skin.btnBorder}`,
                      borderRadius: isRounded ? 5 : 1,
                    }}
                  >
                    PL
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* SEEK / POSITION BAR */}
          <div className="px-[4px] my-[2px]">
            <div
              ref={seekTrackRef}
              onPointerDown={(e) =>
                bindHorizontalSlider(
                  e,
                  seekTrackRef.current,
                  (r) => {
                    const sec = r * effectiveDuration;
                    setDraggingSeek(sec);
                    const c = formatClock(sec);
                    const t = formatClock(effectiveDuration);
                    onTickerMessage(`SEEK TO: ${c.mins}:${c.secs}/${t.mins}:${t.secs} (${Math.round(r * 100)}%)`);
                  },
                  (r) => {
                    const sec = r * effectiveDuration;
                    setDraggingSeek(null);
                    onSeek(sec);
                    onTickerMessage(null);
                  }
                )
              }
              title="Posizione traccia (trascina per cercare)"
              className="relative w-full h-[7px] cursor-pointer flex items-center touch-none"
              style={{
                background: skin.sliderTrackBg,
                borderRadius: isRounded ? 4 : 0,
                boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.8)',
              }}
            >
              <div
                className="h-full"
                style={{
                  width: `${seekPercent * 100}%`,
                  background: skin.sliderFillBg,
                  borderRadius: isRounded ? 4 : 0,
                  opacity: 0.75,
                }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[24px] h-[9px]"
                style={{
                  left: `${Math.max(4.5, Math.min(95.5, seekPercent * 100))}%`,
                  background: skin.sliderThumbBg,
                  border: `1px solid ${skin.sliderThumbBorder}`,
                  borderRadius: isRounded ? 5 : 1,
                  boxShadow: '0 1px 2px rgba(0,0,0,0.65)',
                }}
              />
            </div>
          </div>

          {/* BOTTOM TRANSPORT CONTROLS + SHUFFLE/REPEAT + LIGHTNING BOLT */}
          <div className="flex items-center justify-between gap-1" style={{ height: 26 }}>
            {/* 6 Core Transport Controls */}
            <div className="flex items-center gap-[3px] pl-[2px]">
              {[
                { label: '«', title: 'Brano Precedente (Z)', onClick: onPrev, active: false },
                { label: '▶', title: 'Riproduci (X)', onClick: onPlay, active: playState === 'playing' },
                { label: '❚❚', title: 'Pausa (C)', onClick: onPause, active: playState === 'paused' },
                { label: '■', title: 'Stop (V)', onClick: onStop, active: false },
                { label: '»', title: 'Brano Successivo (B)', onClick: onNext, active: false },
              ].map((btn) => (
                <button
                  key={btn.title}
                  type="button"
                  onClick={btn.onClick}
                  title={btn.title}
                  className="winamp-btn-classic flex items-center justify-center cursor-pointer text-[9px] font-bold"
                  style={{
                    width: isRounded ? 20 : 21,
                    height: isRounded ? 20 : 18,
                    borderRadius: isRounded ? '9999px' : isWin98 ? 0 : 2,
                    background: btn.active ? skin.btnActiveBg : skin.btnBg,
                    color: btn.active ? skin.btnActiveText : skin.btnText,
                    border: `1px solid ${skin.btnBorder}`,
                    boxShadow: isWin98
                      ? 'inset 1px 1px 0 #fff, inset -1px -1px 0 #404040'
                      : '0 1px 2px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.6)',
                  }}
                >
                  {btn.label}
                </button>
              ))}

              {/* Eject / Open File Button */}
              <button
                type="button"
                onClick={onEject}
                title="Apri File Audio dal Computer (L)"
                className="winamp-btn-classic flex items-center justify-center cursor-pointer text-[9px] font-bold ml-[4px]"
                style={{
                  width: isRounded ? 19 : 21,
                  height: isRounded ? 19 : 18,
                  borderRadius: isRounded ? '9999px' : isWin98 ? 0 : 2,
                  background: skin.btnBg,
                  color: skin.btnText,
                  border: `1px solid ${skin.btnBorder}`,
                  boxShadow: isWin98
                    ? 'inset 1px 1px 0 #fff, inset -1px -1px 0 #404040'
                    : '0 1px 2px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.6)',
                }}
              >
                ⏏
              </button>
            </div>

            {/* Right Apron: Shuffle + Repeat + Iconic Nullsoft Lightning Bolt */}
            <div
              className="flex items-center gap-1.5 pl-2.5 pr-1.5 h-[24px]"
              style={{
                background: skin.chassisSecondaryBg,
                borderTopLeftRadius: isRounded ? 14 : 2,
                borderBottomRightRadius: isRounded ? 6 : 0,
                borderTop: `1px solid ${skin.chassisBorderInner}`,
                borderLeft: `1px solid ${skin.chassisBorderInner}`,
              }}
            >
              {/* Shuffle Toggle + LED */}
              <button
                type="button"
                aria-pressed={shuffle}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={onToggleShuffle}
                title="Riproduzione Casuale / Shuffle (S)"
                className="winamp-btn-classic flex items-center gap-1 cursor-pointer touch-manipulation"
              >
                <span
                  className="font-winamp-pixel text-[6.5px] px-[4px] h-[16px] flex items-center justify-center font-bold"
                  style={{
                    background: shuffle ? skin.btnActiveBg : skin.btnBg,
                    color: shuffle ? skin.btnActiveText : skin.btnText,
                    border: `1px solid ${skin.btnBorder}`,
                    borderRadius: isRounded ? 8 : 1,
                  }}
                >
                  123
                </span>
                <span
                  className="w-[5px] h-[5px] rounded-full"
                  style={{
                    background: shuffle ? skin.ledOnColor : skin.ledOffColor,
                    boxShadow: shuffle ? `0 0 5px ${skin.ledOnGlow}` : 'inset 0 1px 1px rgba(0,0,0,0.6)',
                  }}
                />
              </button>

              {/* Repeat Toggle + LED */}
              <button
                type="button"
                aria-pressed={repeat}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={onToggleRepeat}
                title="Ripeti Playlist / Repeat (R)"
                className="winamp-btn-classic flex items-center gap-1 cursor-pointer touch-manipulation"
              >
                <span
                  className="text-[9px] w-[16px] h-[16px] flex items-center justify-center font-bold"
                  style={{
                    background: repeat ? skin.btnActiveBg : skin.btnBg,
                    color: repeat ? skin.btnActiveText : skin.btnText,
                    border: `1px solid ${skin.btnBorder}`,
                    borderRadius: isRounded ? 8 : 1,
                  }}
                >
                  ↻
                </span>
                <span
                  className="w-[5px] h-[5px] rounded-full"
                  style={{
                    background: repeat ? skin.ledOnColor : skin.ledOffColor,
                    boxShadow: repeat ? `0 0 5px ${skin.ledOnGlow}` : 'inset 0 1px 1px rgba(0,0,0,0.6)',
                  }}
                />
              </button>

              {/* Iconic Winamp Lightning Bolt */}
              <button
                type="button"
                onClick={onOpenAbout}
                title="Informazioni su Winamp & Scorciatoie Tastiera"
                className="cursor-pointer hover:scale-110 transition-transform ml-0.5 flex items-center"
              >
                <svg width="14" height="16" viewBox="0 0 16 18" fill="none">
                  <path
                    d="M9.5 1L2 10H7.5L5.5 17L14 7.5H8.5L9.5 1Z"
                    fill={`url(#bolt-${skin.id})`}
                    stroke="#331a00"
                    strokeWidth="0.9"
                    strokeLinejoin="round"
                  />
                  <defs>
                    <linearGradient id={`bolt-${skin.id}`} x1="2" y1="1" x2="14" y2="17" gradientUnits="userSpaceOnUse">
                      <stop stopColor={skin.boltSecondary} />
                      <stop offset="1" stopColor={skin.boltPrimary} />
                    </linearGradient>
                  </defs>
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
