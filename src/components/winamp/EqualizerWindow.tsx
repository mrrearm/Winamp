import React, { useEffect, useRef, useState } from 'react';
import { EQ_BAND_LABELS } from '../../data/eqPresets';
import { EqPreset, SkinDefinition } from '../../types/winamp';

interface EqualizerWindowProps {
  skin: SkinDefinition;
  eqEnabled: boolean;
  autoEq: boolean;
  preamp: number;
  bands: number[];
  presets: EqPreset[];
  activePresetId: string;
  shaded: boolean;
  onStartDrag: (e: React.PointerEvent) => void;
  onToggleEqEnabled: () => void;
  onToggleAutoEq: () => void;
  onPreampChange: (db: number) => void;
  onBandChange: (index: number, db: number) => void;
  onSelectPreset: (preset: EqPreset) => void;
  onSaveCustomPreset: (name: string) => void;
  onResetFlat: () => void;
  onToggleShade: () => void;
  onClose: () => void;
  onTickerMessage: (msg: string | null) => void;
}

export const EqualizerWindow: React.FC<EqualizerWindowProps> = ({
  skin,
  eqEnabled,
  autoEq,
  preamp,
  bands,
  presets,
  activePresetId,
  shaded,
  onStartDrag,
  onToggleEqEnabled,
  onToggleAutoEq,
  onPreampChange,
  onBandChange,
  onSelectPreset,
  onSaveCustomPreset,
  onResetFlat,
  onToggleShade,
  onClose,
  onTickerMessage,
}) => {
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const [savingName, setSavingName] = useState('');
  const [showSaveInput, setShowSaveInput] = useState(false);
  const graphCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const presetMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!presetMenuOpen) return;
    const handleOutside = (e: PointerEvent) => {
      if (presetMenuRef.current && !presetMenuRef.current.contains(e.target as Node)) {
        setPresetMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [presetMenuOpen]);

  const isRounded = skin.chromeStyle === 'modern-rounded';

  // Render smooth spline EQ response curve on the mini canvas
  useEffect(() => {
    const canvas = graphCanvasRef.current;
    if (!canvas || shaded) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle frequency grid
    ctx.strokeStyle = skin.eqGraphGrid;
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += 11) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
      ctx.stroke();
    }
    // 0dB center line
    ctx.beginPath();
    ctx.moveTo(0, Math.floor(h / 2) + 0.5);
    ctx.lineTo(w, Math.floor(h / 2) + 0.5);
    ctx.stroke();

    // Compute band points
    const pts = bands.map((db, idx) => {
      const effectiveDb = eqEnabled ? db + preamp * 0.25 : 0;
      const clamped = Math.max(-12, Math.min(12, effectiveDb));
      const x = (idx / (bands.length - 1)) * (w - 4) + 2;
      const y = h / 2 - (clamped / 12) * (h / 2 - 2);
      return { x, y };
    });

    // Smooth curve through 10 bands
    ctx.strokeStyle = skin.eqCurveColor;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = eqEnabled ? 1 : 0.4;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 0; i < pts.length - 1; i++) {
      const xc = (pts[i].x + pts[i + 1].x) / 2;
      const yc = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc);
    }
    ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }, [bands, preamp, eqEnabled, skin, shaded]);

  const bindVerticalSlider = (
    e: React.PointerEvent<HTMLDivElement>,
    label: string,
    onChange: (db: number) => void
  ) => {
    e.stopPropagation();
    const el = e.currentTarget;
    const update = (clientY: number) => {
      const rect = el.getBoundingClientRect();
      const ratio = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      let db = (ratio * 2 - 1) * 12;
      if (Math.abs(db) < 0.6) db = 0; // Center snap at 0dB
      const rounded = Math.round(db * 10) / 10;
      onChange(rounded);
      onTickerMessage(`EQ: ${label} ${rounded >= 0 ? '+' : ''}${rounded.toFixed(1)} DB`);
    };
    update(e.clientY);
    const move = (ev: PointerEvent) => update(ev.clientY);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      onTickerMessage(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const renderSlider = (
    valueDb: number,
    label: string,
    onChange: (db: number) => void,
    key: string
  ) => {
    const pctFromBottom = ((valueDb + 12) / 24) * 100;
    return (
      <div key={key} className="flex flex-col items-center">
        <div
          onPointerDown={(e) => bindVerticalSlider(e, label, onChange)}
          onDoubleClick={() => {
            onChange(0);
            onTickerMessage(`EQ: ${label} 0.0 DB`);
            window.setTimeout(() => onTickerMessage(null), 800);
          }}
          title={`${label}: ${valueDb >= 0 ? '+' : ''}${valueDb.toFixed(1)} dB (doppio click = 0 dB)`}
          className="relative w-[9px] h-[54px] cursor-ns-resize flex justify-center touch-none"
          style={{
            background: skin.sliderTrackBg,
            borderRadius: isRounded ? 4 : 0,
            boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.85)',
          }}
        >
          {/* Subtle active level fill */}
          <div
            className="absolute bottom-0 w-full opacity-55"
            style={{
              height: `${pctFromBottom}%`,
              background: skin.sliderFillBg,
              borderRadius: isRounded ? 4 : 0,
            }}
          />
          {/* Draggable Thumb */}
          <div
            className="absolute left-1/2 -translate-x-1/2 translate-y-1/2 w-[11px] h-[10px]"
            style={{
              bottom: `${Math.max(8, Math.min(92, pctFromBottom))}%`,
              background: skin.sliderThumbBg,
              border: `1px solid ${skin.sliderThumbBorder}`,
              borderRadius: isRounded ? '9999px' : 1,
              boxShadow: '0 1px 2px rgba(0,0,0,0.65)',
            }}
          />
        </div>
      </div>
    );
  };

  return (
    <div
      className="winamp-window relative select-none"
      style={{
        width: 275,
        height: shaded ? 16 : 116,
        background: skin.eqBg,
        border: `1px solid ${skin.chassisBorderOuter}`,
        borderRadius: isRounded ? 8 : 1,
        boxShadow: `${skin.chassisShadow}, inset 1px 1px 0 ${skin.chassisBorderInner}`,
      }}
    >
      {/* EQUALIZER TITLEBAR */}
      <div
        onPointerDown={onStartDrag}
        onDoubleClick={onToggleShade}
        className="flex items-center justify-between px-1.5 cursor-grab active:cursor-grabbing touch-none"
        style={{
          height: 15,
          background: isRounded ? skin.chassisSecondaryBg : skin.titlebarBg,
          borderTopLeftRadius: isRounded ? 7 : 0,
          borderTopRightRadius: isRounded ? 7 : 0,
          borderBottom: `1px solid ${skin.chassisBorderOuter}`,
        }}
      >
        <div className="flex items-center gap-2">
          <span
            className="font-winamp-pixel text-[8px] tracking-[0.12em] font-bold leading-none px-1.5 py-[1px]"
            style={{
              color: isRounded ? skin.btnText : skin.titlebarText,
              background: isRounded ? skin.eqBg : 'transparent',
              borderRadius: isRounded ? '4px 4px 0 0' : 0,
            }}
          >
            EQUALIZER
          </span>
          {shaded && (
            <span className="font-winamp-pixel text-[7px]" style={{ color: skin.eqCurveColor }}>
              {eqEnabled ? 'ON' : 'OFF'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-[2px]" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={onToggleShade}
            title="Windowshade Equalizzatore"
            className="w-[10px] h-[10px] flex items-center justify-center text-[7px] font-bold cursor-pointer"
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
            onClick={onClose}
            title="Chiudi Equalizzatore"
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

      {/* Optional authentic skin artwork texture on EQ chassis */}
      {!shaded && skin.artBgImage && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-0 overflow-hidden"
          style={{
            top: 15,
            backgroundImage: `url(${skin.artBgImage})`,
            backgroundSize: '275px 348px',
            backgroundPosition: '0 -131px',
            backgroundRepeat: 'no-repeat',
            opacity: skin.artBgOpacity ?? 0.25,
            imageRendering: 'pixelated',
            borderBottomLeftRadius: isRounded ? 7 : 0,
            borderBottomRightRadius: isRounded ? 7 : 0,
          }}
        />
      )}

      {/* EQUALIZER BODY */}
      {!shaded && (
        <div className="relative z-10 flex flex-col justify-between" style={{ height: 100 }}>
          {/* Top Row: ON, AUTO, EQ Curve Graph, PRESETS */}
          <div className="flex items-center justify-between px-2 pt-[4px] gap-1 relative">
            <div className="flex items-center gap-[3px]">
              <button
                type="button"
                onClick={onToggleEqEnabled}
                title="Attiva / Disattiva Equalizzatore"
                className="winamp-btn-classic font-winamp-pixel text-[7px] px-[5px] h-[14px] flex items-center justify-center cursor-pointer"
                style={{
                  background: eqEnabled ? skin.btnActiveBg : skin.btnBg,
                  color: eqEnabled ? skin.btnActiveText : skin.btnText,
                  border: `1px solid ${skin.btnBorder}`,
                  borderRadius: isRounded ? 6 : 1,
                }}
              >
                ON
              </button>
              <button
                type="button"
                onClick={onToggleAutoEq}
                title="Auto-Equalizzatore per traccia"
                className="winamp-btn-classic font-winamp-pixel text-[7px] px-[5px] h-[14px] flex items-center justify-center cursor-pointer"
                style={{
                  background: autoEq ? skin.btnActiveBg : skin.btnBg,
                  color: autoEq ? skin.btnActiveText : skin.btnText,
                  border: `1px solid ${skin.btnBorder}`,
                  borderRadius: isRounded ? 6 : 1,
                }}
              >
                AUTO
              </button>
            </div>

            {/* Live Spline EQ Graph */}
            <div
              className="overflow-hidden shrink-0"
              style={{
                width: 112,
                height: 18,
                background: skin.eqGraphBg,
                border: `1px solid ${skin.btnBorder}`,
                borderRadius: isRounded ? 3 : 0,
              }}
            >
              <canvas ref={graphCanvasRef} width={110} height={16} className="block" />
            </div>

            {/* PRESETS Button */}
            <button
              type="button"
              onClick={() => setPresetMenuOpen((v) => !v)}
              title="Carica o salva preset Equalizzatore"
              className="winamp-btn-classic font-winamp-pixel text-[7px] px-[6px] h-[14px] flex items-center justify-center cursor-pointer shrink-0"
              style={{
                background: presetMenuOpen ? skin.btnActiveBg : skin.btnBg,
                color: presetMenuOpen ? skin.btnActiveText : skin.btnText,
                border: `1px solid ${skin.btnBorder}`,
                borderRadius: isRounded ? 6 : 1,
              }}
            >
              PRESETS
            </button>

            {/* Presets Popover Menu */}
            {presetMenuOpen && (
              <div
                ref={presetMenuRef}
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute right-2 top-[22px] z-50 w-48 max-h-56 overflow-y-auto custom-scrollbar border shadow-2xl py-1 text-[11px] font-sans"
                style={{
                  background: '#161c28',
                  borderColor: '#475569',
                  color: '#f1f5f9',
                }}
              >
                <div className="px-2.5 py-1 flex items-center justify-between border-b border-slate-700/80">
                  <span className="text-[10px] font-semibold text-slate-300">Preset EQ Winamp</span>
                  <button
                    type="button"
                    onClick={() => {
                      onResetFlat();
                      setPresetMenuOpen(false);
                    }}
                    className="text-[10px] text-blue-400 hover:text-blue-300 cursor-pointer"
                  >
                    Azzera (0 dB)
                  </button>
                </div>

                {presets.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelectPreset(p);
                      setPresetMenuOpen(false);
                    }}
                    className={`w-full text-left px-2.5 py-1 flex items-center justify-between hover:bg-blue-600/80 cursor-pointer ${
                      activePresetId === p.id ? 'bg-blue-600/40 text-white font-medium' : 'text-slate-200'
                    }`}
                  >
                    <span className="truncate">{p.name}</span>
                    {activePresetId === p.id && <span className="text-[10px]">✓</span>}
                  </button>
                ))}

                <div className="border-t border-slate-700/80 mt-1 pt-1 px-2">
                  {!showSaveInput ? (
                    <button
                      type="button"
                      onClick={() => setShowSaveInput(true)}
                      className="w-full text-left py-1 text-[10px] text-sky-400 hover:text-sky-300 cursor-pointer"
                    >
                      + Salva curva corrente come preset...
                    </button>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const trimmed = savingName.trim();
                        if (trimmed) {
                          onSaveCustomPreset(trimmed);
                          setSavingName('');
                          setShowSaveInput(false);
                          setPresetMenuOpen(false);
                        }
                      }}
                      className="flex items-center gap-1 py-1"
                    >
                      <input
                        type="text"
                        value={savingName}
                        onChange={(e) => setSavingName(e.target.value)}
                        placeholder="Nome preset..."
                        autoFocus
                        className="flex-1 min-w-0 bg-slate-900 border border-slate-600 rounded px-1.5 py-0.5 text-[10px] text-white outline-none focus:border-blue-400"
                      />
                      <button
                        type="submit"
                        className="px-2 py-0.5 bg-blue-600 text-white rounded text-[10px] cursor-pointer"
                      >
                        OK
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Sliders Row: PREAMP + Ruler + 10 Bands */}
          <div className="flex items-center justify-between px-[10px] pt-[2px]">
            {/* PREAMP Slider */}
            {renderSlider(preamp, 'PREAMP', onPreampChange, 'preamp')}

            {/* +12 dB / +0 dB / -12 dB Authentic Ruler */}
            <div
              className="flex flex-col justify-between items-center h-[54px] px-[2px] font-winamp-mono text-[6.5px] leading-none shrink-0"
              style={{ color: skin.eqRulerText }}
            >
              <span>+12 db</span>
              <span>+ 0 db</span>
              <span>-12 db</span>
            </div>

            {/* 10 Frequency Sliders */}
            <div className="flex items-center justify-between flex-1 pl-[2px]">
              {bands.map((db, idx) =>
                renderSlider(db, `${EQ_BAND_LABELS[idx]}HZ`, (val) => onBandChange(idx, val), `band-${idx}`)
              )}
            </div>
          </div>

          {/* Bottom Frequency Label Bar */}
          <div
            className="flex items-center justify-between px-[7px] font-winamp-pixel text-[6.5px] leading-none"
            style={{
              height: 13,
              background: skin.eqLabelBarBg,
              color: skin.eqLabelText,
              borderBottomLeftRadius: isRounded ? 7 : 0,
              borderBottomRightRadius: isRounded ? 7 : 0,
            }}
          >
            <span className="w-[38px]">PREAMP</span>
            <div className="flex items-center justify-between flex-1 pl-[16px]">
              {EQ_BAND_LABELS.map((lbl) => (
                <span key={lbl} className="w-[16px] text-center">
                  {lbl}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
