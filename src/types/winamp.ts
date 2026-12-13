export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  year: string;
  genre: string;
  duration: number; // seconds
  bitrate: number; // kbps
  sampleRate: number; // kHz
  channels: 'STEREO' | 'MONO';
  sourceType: 'demo' | 'file' | 'url';
  demoKey?: string;
  url?: string;
  fileName?: string;
}

export type VisualizerMode = 'spectrum' | 'oscilloscope' | 'off';

export type AvsPresetId =
  | 'milkdrop-plasma'
  | 'spectrum-bars'
  | 'neon-oscilloscope'
  | 'starfield-tunnel'
  | 'circular-eq';

export interface EqPreset {
  id: string;
  name: string;
  preamp: number; // -12 to +12
  bands: number[]; // 10 bands: 60, 170, 310, 600, 1k, 3k, 6k, 12k, 14k, 16k (-12 to +12)
  custom?: boolean;
}

export type SkinCategory = 'all' | 'official' | 'hifi' | 'retro-os' | 'scifi' | 'cult';

export interface SkinDefinition {
  id: string;
  name: string;
  year: string;
  author: string;
  category: Exclude<SkinCategory, 'all'>;
  eraNote: string;
  /** Visual shape style: 'modern-rounded' matches Winamp3/5 silver-blue screenshot; 'classic-sharp' matches 1998 Winamp 2.x */
  chromeStyle: 'modern-rounded' | 'classic-sharp' | 'brushed-hifi' | 'win98-bevel';
  /** Main chassis & framing */
  chassisBg: string;
  chassisSecondaryBg: string;
  chassisBorderOuter: string;
  chassisBorderInner: string;
  chassisShadow: string;
  /** Titlebars */
  titlebarBg: string;
  titlebarInactiveBg: string;
  titlebarText: string;
  titlebarLinesColor: string;
  titlebarBtnBg: string;
  titlebarBtnText: string;
  /** LCD Display */
  lcdBg: string;
  lcdBorder: string;
  lcdDigitColor: string;
  lcdDigitGlow: string;
  lcdTextColor: string;
  lcdDimColor: string;
  lcdBadgeActiveBg: string;
  lcdBadgeActiveText: string;
  /** Spectrum & Oscilloscope colors */
  specLow: string;
  specMid: string;
  specHigh: string;
  specPeak: string;
  oscColor: string;
  /** Sliders & Controls */
  sliderTrackBg: string;
  sliderFillBg: string;
  sliderThumbBg: string;
  sliderThumbBorder: string;
  /** Buttons */
  btnBg: string;
  btnHoverBg: string;
  btnActiveBg: string;
  btnBorder: string;
  btnText: string;
  btnActiveText: string;
  ledOnColor: string;
  ledOnGlow: string;
  ledOffColor: string;
  /** Equalizer specific */
  eqBg: string;
  eqGraphBg: string;
  eqGraphGrid: string;
  eqCurveColor: string;
  eqLabelBarBg: string;
  eqLabelText: string;
  eqRulerText: string;
  /** Playlist specific */
  plBg: string;
  plText: string;
  plCurrentText: string;
  plSelectedBg: string;
  plSelectedText: string;
  plFooterBg: string;
  plScrollTrack: string;
  plScrollThumb: string;
  /** Accent bolt / emblem */
  boltPrimary: string;
  boltSecondary: string;
  /** Preview swatch metadata */
  accentHex: string;
  /** Optional custom titlebar wordmark (defaults to WINAMP) */
  titlebarLabel?: string;
  /** Optional authentic skin preview image path (275x348 pixel sheet) */
  previewImage?: string;
  /** Optional chassis artwork overlay image path */
  artBgImage?: string;
  /** Opacity for subtle chassis artwork texture behind live controls */
  artBgOpacity?: number;
}

export interface DesktopBackdrop {
  id: string;
  name: string;
  era: string;
  cssBackground: string;
  gridOverlay?: boolean;
}

export interface WindowPosition {
  x: number;
  y: number;
}

export type WindowId = 'main' | 'eq' | 'pl' | 'vis';
