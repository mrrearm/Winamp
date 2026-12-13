import React, { useEffect, useRef, useState } from 'react';
import { AvsPresetId, SkinDefinition } from '../../types/winamp';
import { WinampAudioEngine } from '../../audio/WinampAudioEngine';

interface VisualizerWindowProps {
  skin: SkinDefinition;
  engine: WinampAudioEngine | null;
  playState: 'playing' | 'paused' | 'stopped';
  onStartDrag: (e: React.PointerEvent) => void;
  onClose: () => void;
}

const AVS_PRESETS: { id: AvsPresetId; label: string }[] = [
  { id: 'milkdrop-plasma', label: 'Milkdrop Plasma' },
  { id: 'spectrum-bars', label: 'Spectrum Fire' },
  { id: 'neon-oscilloscope', label: 'AVS Oscilloscope' },
  { id: 'starfield-tunnel', label: 'Warp Tunnel' },
  { id: 'circular-eq', label: 'Radial Pulse' },
];

export const VisualizerWindow: React.FC<VisualizerWindowProps> = ({
  skin,
  engine,
  playState,
  onStartDrag,
  onClose,
}) => {
  const [presetIndex, setPresetIndex] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const preset = AVS_PRESETS[presetIndex];
  const isRounded = skin.chromeStyle === 'modern-rounded';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let tick = 0;
    const peaks = new Array(32).fill(0);

    const render = () => {
      tick += 0.03;
      const w = canvas.width;
      const h = canvas.height;
      const freq = engine?.getFrequencyData();
      const wave = engine?.getTimeDomainData();

      let bassEnergy = 0;
      if (freq && playState === 'playing') {
        for (let i = 0; i < 8; i++) bassEnergy += freq[i];
        bassEnergy = bassEnergy / (8 * 255);
      }

      if (preset.id === 'milkdrop-plasma') {
        ctx.fillStyle = 'rgba(4, 8, 18, 0.16)';
        ctx.fillRect(0, 0, w, h);

        const cx = w / 2;
        const cy = h / 2;
        const rings = 6;
        for (let r = 0; r < rings; r++) {
          const radius = 16 + r * 18 + bassEnergy * 28 + Math.sin(tick * 2 + r) * 8;
          ctx.beginPath();
          for (let a = 0; a <= Math.PI * 2 + 0.1; a += 0.14) {
            const bin = Math.floor(((a / (Math.PI * 2)) * 48) % 64);
            const amp = freq && playState === 'playing' ? (freq[bin] / 255) * 16 : Math.sin(a * 4 + tick) * 3;
            const px = cx + Math.cos(a + tick * (r % 2 === 0 ? 0.6 : -0.5)) * (radius + amp);
            const py = cy + Math.sin(a + tick * (r % 2 === 0 ? 0.6 : -0.5)) * (radius + amp);
            if (a === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          const hue = (tick * 50 + r * 42) % 360;
          ctx.strokeStyle = `hsla(${hue}, 90%, 62%, 0.72)`;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      } else if (preset.id === 'spectrum-bars') {
        ctx.fillStyle = '#03060d';
        ctx.fillRect(0, 0, w, h);
        const bars = 32;
        const barW = Math.floor((w - 16) / bars) - 2;
        for (let i = 0; i < bars; i++) {
          let val = 0;
          if (freq && playState === 'playing') {
            const idx = Math.floor((i / bars) * (freq.length * 0.75));
            val = freq[idx] / 255;
          } else {
            val = 0.06 + Math.abs(Math.sin(tick * 1.4 + i * 0.35)) * 0.05;
          }
          const bh = Math.round(val * (h - 14));
          peaks[i] = Math.max(bh, peaks[i] - 0.8);
          const x = 8 + i * (barW + 2);
          const grad = ctx.createLinearGradient(0, h, 0, 8);
          grad.addColorStop(0, skin.specLow);
          grad.addColorStop(0.55, skin.specMid);
          grad.addColorStop(1, skin.specHigh);
          ctx.fillStyle = grad;
          ctx.fillRect(x, h - bh - 4, barW, bh);

          ctx.fillStyle = skin.specPeak;
          ctx.fillRect(x, h - peaks[i] - 6, barW, 2);
        }
      } else if (preset.id === 'neon-oscilloscope') {
        ctx.fillStyle = 'rgba(2, 6, 14, 0.25)';
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, h / 2);
        ctx.lineTo(w, h / 2);
        ctx.stroke();

        ctx.strokeStyle = skin.oscColor;
        ctx.lineWidth = 2;
        ctx.shadowColor = skin.oscColor;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        const len = wave ? wave.length : 128;
        for (let x = 0; x < w; x++) {
          const idx = Math.floor((x / w) * len);
          const s =
            wave && playState === 'playing'
              ? (wave[idx] - 128) / 128
              : Math.sin(x * 0.05 + tick * 2) * 0.08;
          const y = h / 2 + s * (h * 0.42);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.shadowBlur = 0;
      } else if (preset.id === 'starfield-tunnel') {
        ctx.fillStyle = 'rgba(2, 5, 12, 0.28)';
        ctx.fillRect(0, 0, w, h);
        const cx = w / 2;
        const cy = h / 2;
        for (let i = 0; i < 42; i++) {
          const angle = i * 2.39996 + tick * 0.4;
          const depth = ((i * 7 + tick * (38 + bassEnergy * 85)) % 140) / 140;
          const dist = depth * Math.max(w, h) * 0.65;
          const x = cx + Math.cos(angle) * dist;
          const y = cy + Math.sin(angle) * dist;
          const size = 1 + depth * (2.6 + bassEnergy * 3);
          ctx.fillStyle = i % 2 === 0 ? skin.specHigh : skin.specMid;
          ctx.fillRect(x, y, size, size);
        }
      } else {
        // circular-eq
        ctx.fillStyle = 'rgba(4, 8, 16, 0.24)';
        ctx.fillRect(0, 0, w, h);
        const cx = w / 2;
        const cy = h / 2;
        const count = 48;
        const baseR = 26 + bassEnergy * 14;
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2 + tick * 0.35;
          const val = freq && playState === 'playing' ? freq[i % 64] / 255 : 0.1;
          const len = 8 + val * 42;
          ctx.strokeStyle = val > 0.65 ? skin.specHigh : val > 0.35 ? skin.specMid : skin.specLow;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(angle) * baseR, cy + Math.sin(angle) * baseR);
          ctx.lineTo(cx + Math.cos(angle) * (baseR + len), cy + Math.sin(angle) * (baseR + len));
          ctx.stroke();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [engine, playState, preset.id, skin]);

  return (
    <div
      className="winamp-window relative select-none flex flex-col"
      style={{
        width: 275,
        height: 176,
        background: skin.chassisBg,
        border: `1px solid ${skin.chassisBorderOuter}`,
        borderRadius: isRounded ? 8 : 1,
        boxShadow: `${skin.chassisShadow}, inset 1px 1px 0 ${skin.chassisBorderInner}`,
      }}
    >
      {/* Titlebar */}
      <div
        onPointerDown={onStartDrag}
        className="flex items-center justify-between px-1.5 cursor-grab active:cursor-grabbing shrink-0 touch-none"
        style={{
          height: 15,
          background: skin.titlebarBg,
          borderTopLeftRadius: isRounded ? 7 : 0,
          borderTopRightRadius: isRounded ? 7 : 0,
          borderBottom: `1px solid ${skin.chassisBorderOuter}`,
        }}
      >
        <div className="flex-1 mr-1.5 flex flex-col gap-[2px] opacity-75">
          <div className="h-[1px]" style={{ background: skin.titlebarLinesColor }} />
          <div className="h-[1px]" style={{ background: skin.titlebarLinesColor }} />
        </div>
        <span className="font-winamp-pixel text-[8px] tracking-[0.12em] font-bold shrink-0" style={{ color: skin.titlebarText }}>
          AVS / MILKDROP
        </span>
        <div className="flex-1 ml-1.5 flex flex-col gap-[2px] opacity-75">
          <div className="h-[1px]" style={{ background: skin.titlebarLinesColor }} />
          <div className="h-[1px]" style={{ background: skin.titlebarLinesColor }} />
        </div>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onClose}
          title="Chiudi Visualizzatore"
          className="w-[10px] h-[10px] ml-1 flex items-center justify-center text-[7px] font-bold cursor-pointer"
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

      {/* Canvas Viewport */}
      <div className="flex-1 p-[5px] flex flex-col gap-[4px]">
        <div
          className="flex-1 overflow-hidden relative cursor-pointer"
          onClick={() => setPresetIndex((i) => (i + 1) % AVS_PRESETS.length)}
          title="Clicca per cambiare effetto AVS"
          style={{
            background: '#03060d',
            border: `1px solid ${skin.lcdBorder}`,
          }}
        >
          <canvas ref={canvasRef} width={263} height={126} className="w-full h-full block" />
        </div>

        {/* Preset Switcher Footer */}
        <div className="flex items-center justify-between gap-1 px-0.5">
          <button
            type="button"
            onClick={() => setPresetIndex((i) => (i - 1 + AVS_PRESETS.length) % AVS_PRESETS.length)}
            className="winamp-btn-classic font-winamp-pixel text-[7px] px-1.5 h-[15px] cursor-pointer"
            style={{
              background: skin.btnBg,
              color: skin.btnText,
              border: `1px solid ${skin.btnBorder}`,
              borderRadius: isRounded ? 4 : 1,
            }}
          >
            ◀
          </button>
          <span
            className="font-winamp-pixel text-[7.5px] truncate text-center flex-1"
            style={{ color: skin.btnText }}
          >
            {preset.label}
          </span>
          <button
            type="button"
            onClick={() => setPresetIndex((i) => (i + 1) % AVS_PRESETS.length)}
            className="winamp-btn-classic font-winamp-pixel text-[7px] px-1.5 h-[15px] cursor-pointer"
            style={{
              background: skin.btnBg,
              color: skin.btnText,
              border: `1px solid ${skin.btnBorder}`,
              borderRadius: isRounded ? 4 : 1,
            }}
          >
            ▶
          </button>
        </div>
      </div>
    </div>
  );
};
