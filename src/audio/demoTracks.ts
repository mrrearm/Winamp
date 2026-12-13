import { Track } from '../types/winamp';

export const INITIAL_DEMO_TRACKS: Track[] = [
  {
    id: 'demo-llama',
    artist: 'DJ Mike Llama',
    title: 'Llama Whipping Intro',
    album: 'Winamp 2.x Demo',
    year: '1998',
    genre: 'Intro / Classic',
    duration: 6,
    bitrate: 128,
    sampleRate: 44,
    channels: 'STEREO',
    sourceType: 'demo',
    demoKey: 'llama',
    fileName: 'demo.mp3',
  },
  {
    id: 'demo-industrial',
    artist: 'Static Neon',
    title: 'Rock Is Electric (99 Mix)',
    album: 'Industrial Vault',
    year: '1999',
    genre: 'Industrial Rock',
    duration: 48,
    bitrate: 192,
    sampleRate: 44,
    channels: 'STEREO',
    sourceType: 'demo',
    demoKey: 'industrial',
    fileName: '02_rock_is_electric.mp3',
  },
  {
    id: 'demo-spybreak',
    artist: 'Propeller Groove',
    title: 'Spybreak! (Big Beat Short)',
    album: 'Lobby Sessions 1999',
    year: '1999',
    genre: 'Big Beat / Breakbeat',
    duration: 52,
    bitrate: 128,
    sampleRate: 44,
    channels: 'STEREO',
    sourceType: 'demo',
    demoKey: 'spybreak',
    fileName: '03_spybreak_bigbeat.mp3',
  },
  {
    id: 'demo-badblood',
    artist: 'Ministry of Synth',
    title: 'Bad Voltage Pulse',
    album: 'Dark Floor',
    year: '1999',
    genre: 'EBM / Dark Electro',
    duration: 46,
    bitrate: 160,
    sampleRate: 44,
    channels: 'STEREO',
    sourceType: 'demo',
    demoKey: 'badblood',
    fileName: '04_bad_voltage.mp3',
  },
  {
    id: 'demo-eurotrance',
    artist: 'Club 2000',
    title: 'Midnight Eurotrance Anthem',
    album: 'Ibiza MP3 Rip',
    year: '2000',
    genre: 'Eurotrance',
    duration: 54,
    bitrate: 192,
    sampleRate: 44,
    channels: 'STEREO',
    sourceType: 'demo',
    demoKey: 'eurotrance',
    fileName: '05_midnight_eurotrance.mp3',
  },
  {
    id: 'demo-chiptune',
    artist: 'Amiga Tracker',
    title: 'Keygen Sunset (MOD Rip)',
    album: 'Demoscene 1998',
    year: '1998',
    genre: 'Chiptune / MOD',
    duration: 44,
    bitrate: 128,
    sampleRate: 44,
    channels: 'STEREO',
    sourceType: 'demo',
    demoKey: 'chiptune',
    fileName: '06_keygen_sunset.mp3',
  },
];

const blobCache = new Map<string, string>();
const inFlightCache = new Map<string, Promise<string>>();

/** Fast Int16Array WAV encoder that optionally tiles a seamless rendered loop to targetDuration */
function audioBufferToWavBlobUrl(buffer: AudioBuffer, targetDuration?: number): string {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const loopFrames = buffer.length;
  const totalFrames =
    targetDuration && targetDuration > loopFrames / sampleRate
      ? Math.floor(targetDuration * sampleRate)
      : loopFrames;

  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = totalFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  // Convert one rendered loop into Int16 samples once, then tile via native TypedArray.set() (~1ms!)
  const loopSamples = new Int16Array(loopFrames * numChannels);
  const ch0 = buffer.getChannelData(0);
  const ch1 = numChannels > 1 ? buffer.getChannelData(1) : ch0;

  if (numChannels === 2) {
    for (let i = 0, j = 0; i < loopFrames; i++, j += 2) {
      const s0 = ch0[i];
      const s1 = ch1[i];
      loopSamples[j] = s0 <= -1 ? -32768 : s0 >= 1 ? 32767 : (s0 * 32767) | 0;
      loopSamples[j + 1] = s1 <= -1 ? -32768 : s1 >= 1 ? 32767 : (s1 * 32767) | 0;
    }
  } else {
    for (let i = 0; i < loopFrames; i++) {
      const s0 = ch0[i];
      loopSamples[i] = s0 <= -1 ? -32768 : s0 >= 1 ? 32767 : (s0 * 32767) | 0;
    }
  }

  const pcmOut = new Int16Array(arrayBuffer, 44, totalFrames * numChannels);
  const loopSampleLen = loopSamples.length;
  let pos = 0;
  while (pos < pcmOut.length) {
    const remaining = pcmOut.length - pos;
    if (remaining >= loopSampleLen) {
      pcmOut.set(loopSamples, pos);
      pos += loopSampleLen;
    } else {
      pcmOut.set(loopSamples.subarray(0, remaining), pos);
      pos += remaining;
    }
  }

  // Smooth tiny fade-out at the very end so tracks never click
  const fadeFrames = Math.min(Math.floor(sampleRate * 0.25), totalFrames);
  const fadeStartFrame = totalFrames - fadeFrames;
  for (let f = 0; f < fadeFrames; f++) {
    const mult = 1 - f / fadeFrames;
    const idx = (fadeStartFrame + f) * numChannels;
    pcmOut[idx] = (pcmOut[idx] * mult) | 0;
    if (numChannels === 2) {
      pcmOut[idx + 1] = (pcmOut[idx + 1] * mult) | 0;
    }
  }

  const blob = new Blob([arrayBuffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function createNoiseBuffer(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buf;
}

function scheduleKick(ctx: OfflineAudioContext, dest: AudioNode, time: number, punch = 1, pitchStart = 155, pitchEnd = 42) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(pitchStart, time);
  osc.frequency.exponentialRampToValueAtTime(pitchEnd, time + 0.11);
  gain.gain.setValueAtTime(0.85 * punch, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.24);
}

function scheduleSnare(ctx: OfflineAudioContext, dest: AudioNode, noiseBuf: AudioBuffer, time: number, level = 0.55) {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1850;
  filter.Q.value = 0.9;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(level, time);
  ng.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
  noise.connect(filter);
  filter.connect(ng);
  ng.connect(dest);
  noise.start(time);
  noise.stop(time + 0.18);
}

function scheduleHat(ctx: OfflineAudioContext, dest: AudioNode, noiseBuf: AudioBuffer, time: number, open = false, level = 0.22) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = open ? 6500 : 8800;
  const gain = ctx.createGain();
  const dur = open ? 0.16 : 0.042;
  gain.gain.setValueAtTime(level, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
  src.connect(hp);
  hp.connect(gain);
  gain.connect(dest);
  src.start(time);
  src.stop(time + dur + 0.015);
}

function scheduleNote(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  time: number,
  dur: number,
  freq: number,
  type: OscillatorType,
  level: number,
  cutoff = 3600
) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, time);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(cutoff * 1.35, time);
  filter.frequency.exponentialRampToValueAtTime(Math.max(240, cutoff * 0.55), time + dur);
  filter.Q.value = 2.6;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(level, time + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(dest);

  osc.start(time);
  osc.stop(time + dur + 0.015);
}

function renderLlamaIntro(ctx: OfflineAudioContext, master: AudioNode, noiseBuf: AudioBuffer) {
  const chord = [48, 55, 60, 64, 67];
  chord.forEach((m) => {
    scheduleNote(ctx, master, 0.12, 0.55, midiToFreq(m), 'sawtooth', 0.13, 3200);
  });
  scheduleKick(ctx, master, 0.12, 0.9);

  const rhythm = [0.75, 1.0, 1.35, 1.6, 1.85, 2.15, 2.45, 2.75];
  const pitches = [55, 60, 58, 62, 65, 63, 60, 55];
  rhythm.forEach((t, i) => {
    scheduleNote(ctx, master, t, 0.2, midiToFreq(pitches[i]), 'square', 0.16, 2400);
    if (i % 2 === 0) scheduleKick(ctx, master, t, 0.6);
    else scheduleHat(ctx, master, noiseBuf, t, false, 0.2);
  });

  // Classic whip crack sweep at 3.25s
  const whipSrc = ctx.createBufferSource();
  whipSrc.buffer = noiseBuf;
  const whipFilter = ctx.createBiquadFilter();
  whipFilter.type = 'bandpass';
  whipFilter.frequency.setValueAtTime(550, 3.15);
  whipFilter.frequency.exponentialRampToValueAtTime(6200, 3.36);
  whipFilter.Q.value = 3.5;
  const whipGain = ctx.createGain();
  whipGain.gain.setValueAtTime(0.001, 3.15);
  whipGain.gain.linearRampToValueAtTime(0.7, 3.34);
  whipGain.gain.exponentialRampToValueAtTime(0.001, 3.55);
  whipSrc.connect(whipFilter);
  whipFilter.connect(whipGain);
  whipGain.connect(master);
  whipSrc.start(3.15);
  whipSrc.stop(3.6);

  // Playful synth "bleat" vibrato at 3.7s
  const bleat = ctx.createOscillator();
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  const bGain = ctx.createGain();
  bleat.type = 'sawtooth';
  bleat.frequency.setValueAtTime(360, 3.7);
  bleat.frequency.linearRampToValueAtTime(295, 4.45);
  lfo.frequency.value = 18;
  lfoGain.gain.value = 28;
  lfo.connect(lfoGain);
  lfoGain.connect(bleat.frequency);
  bGain.gain.setValueAtTime(0.001, 3.7);
  bGain.gain.linearRampToValueAtTime(0.18, 3.78);
  bGain.gain.exponentialRampToValueAtTime(0.001, 4.55);
  const bFilter = ctx.createBiquadFilter();
  bFilter.type = 'bandpass';
  bFilter.frequency.value = 1100;
  bFilter.Q.value = 2.4;
  bleat.connect(bFilter);
  bFilter.connect(bGain);
  bGain.connect(master);
  bleat.start(3.7);
  lfo.start(3.7);
  bleat.stop(4.6);
  lfo.stop(4.6);

  [48, 55, 60, 67, 72].forEach((m) => {
    scheduleNote(ctx, master, 4.65, 1.1, midiToFreq(m), 'sawtooth', 0.13, 4200);
  });
  scheduleKick(ctx, master, 4.65, 1);
  scheduleSnare(ctx, master, noiseBuf, 4.65, 0.45);
}

interface GrooveConfig {
  bpm: number;
  bassPattern: number[];
  leadPattern: number[];
  kickSteps: number[];
  snareSteps: number[];
  hatSteps: number[];
  bassWave: OscillatorType;
  leadWave: OscillatorType;
  leadCutoff: number;
  swing?: number;
}

const GROOVE_CONFIGS: Record<string, GrooveConfig> = {
  spybreak: {
    bpm: 130,
    kickSteps: [0, 3, 6, 10],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14, 15],
    bassPattern: [38, 0, 38, 41, 0, 38, 45, 0, 38, 0, 41, 0, 43, 0, 41, 38],
    leadPattern: [62, 0, 65, 0, 69, 67, 65, 0, 62, 0, 0, 65, 67, 0, 69, 72],
    bassWave: 'sawtooth',
    leadWave: 'sawtooth',
    leadCutoff: 3400,
    swing: 0.08,
  },
  industrial: {
    bpm: 124,
    kickSteps: [0, 4, 8, 12, 14],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    bassPattern: [36, 36, 0, 39, 41, 0, 36, 0, 36, 36, 43, 0, 41, 39, 36, 0],
    leadPattern: [60, 0, 63, 60, 67, 0, 65, 63, 60, 0, 72, 0, 70, 67, 63, 0],
    bassWave: 'square',
    leadWave: 'sawtooth',
    leadCutoff: 2800,
  },
  badblood: {
    bpm: 128,
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12, 15],
    hatSteps: [2, 6, 10, 14],
    bassPattern: [33, 33, 45, 33, 36, 33, 43, 33, 33, 33, 45, 33, 40, 38, 36, 33],
    leadPattern: [57, 0, 60, 0, 64, 0, 67, 64, 60, 0, 57, 0, 62, 60, 57, 0],
    bassWave: 'sawtooth',
    leadWave: 'square',
    leadCutoff: 2500,
  },
  eurotrance: {
    bpm: 138,
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    hatSteps: [2, 6, 10, 14, 15],
    bassPattern: [0, 45, 45, 0, 0, 45, 45, 0, 0, 48, 48, 0, 0, 43, 43, 0],
    leadPattern: [69, 72, 76, 72, 69, 72, 76, 79, 76, 72, 69, 72, 74, 72, 69, 67],
    bassWave: 'sawtooth',
    leadWave: 'sawtooth',
    leadCutoff: 4600,
  },
  chiptune: {
    bpm: 134,
    kickSteps: [0, 6, 8, 14],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    bassPattern: [48, 0, 60, 0, 45, 0, 57, 0, 41, 0, 53, 0, 43, 0, 55, 0],
    leadPattern: [72, 76, 79, 84, 79, 76, 72, 76, 69, 72, 76, 81, 76, 72, 67, 74],
    bassWave: 'triangle',
    leadWave: 'square',
    leadCutoff: 5200,
  },
};

function renderGrooveLoop(
  ctx: OfflineAudioContext,
  master: AudioNode,
  noiseBuf: AudioBuffer,
  config: GrooveConfig,
  bars: number
) {
  const stepSec = 60 / config.bpm / 4;
  const totalSteps = bars * 16;

  for (let step = 0; step < totalSteps; step++) {
    const bar = Math.floor(step / 16);
    const stepInBar = step % 16;
    const swingOffset = step % 2 === 1 ? (config.swing || 0) * stepSec : 0;
    const t = step * stepSec + swingOffset;
    const transpose = bar === 2 ? 3 : bar === 3 ? -2 : 0;

    if (config.kickSteps.includes(stepInBar)) {
      scheduleKick(ctx, master, t, 0.92);
    }
    if (config.snareSteps.includes(stepInBar)) {
      scheduleSnare(ctx, master, noiseBuf, t, 0.52);
    }
    if (config.hatSteps.includes(stepInBar)) {
      scheduleHat(ctx, master, noiseBuf, t, stepInBar === 14, 0.18);
    }

    const bassMidi = config.bassPattern[stepInBar];
    if (bassMidi > 0) {
      scheduleNote(
        ctx,
        master,
        t,
        stepSec * 1.5,
        midiToFreq(bassMidi + transpose),
        config.bassWave,
        0.25,
        bar === 1 ? 1900 : 1250
      );
    }

    const leadMidi = config.leadPattern[step % config.leadPattern.length];
    if (leadMidi > 0) {
      scheduleNote(
        ctx,
        master,
        t,
        stepSec * 1.75,
        midiToFreq(leadMidi + transpose),
        config.leadWave,
        0.19,
        config.leadCutoff + (bar === 2 ? 900 : 0)
      );
    }
  }
}

export async function getDemoTrackBlobUrl(demoKey: string, duration: number): Promise<string> {
  const cached = blobCache.get(demoKey);
  if (cached) return cached;

  const existing = inFlightCache.get(demoKey);
  if (existing) return existing;

  const promise = (async () => {
    const sampleRate = 22050;

    if (demoKey === 'llama') {
      const offlineCtx = new OfflineAudioContext(2, Math.floor(sampleRate * duration), sampleRate);
      const master = offlineCtx.createGain();
      master.gain.value = 0.85;
      master.connect(offlineCtx.destination);
      const noiseBuf = createNoiseBuffer(offlineCtx, 0.45);
      renderLlamaIntro(offlineCtx, master, noiseBuf);
      const rendered = await offlineCtx.startRendering();
      const url = audioBufferToWavBlobUrl(rendered);
      blobCache.set(demoKey, url);
      return url;
    }

    // Render a crisp 4-bar groove loop (~7.5s, <30ms CPU!) and tile instantaneously via Int16Array to full duration
    const config = GROOVE_CONFIGS[demoKey] ?? GROOVE_CONFIGS.chiptune;
    const bars = 4;
    const loopDuration = (60 / config.bpm) * 4 * bars;
    const offlineCtx = new OfflineAudioContext(2, Math.floor(sampleRate * loopDuration), sampleRate);
    const master = offlineCtx.createGain();
    master.gain.value = 0.82;
    master.connect(offlineCtx.destination);
    const noiseBuf = createNoiseBuffer(offlineCtx, 0.35);

    renderGrooveLoop(offlineCtx, master, noiseBuf, config, bars);
    const rendered = await offlineCtx.startRendering();
    const url = audioBufferToWavBlobUrl(rendered, duration);
    blobCache.set(demoKey, url);
    return url;
  })();

  inFlightCache.set(demoKey, promise);
  try {
    return await promise;
  } finally {
    inFlightCache.delete(demoKey);
  }
}

/** Quietly pre-render a demo track in the background so playback starts in 0ms */
export function prewarmDemoTrack(demoKey?: string, duration?: number): void {
  if (!demoKey || !duration || blobCache.has(demoKey) || inFlightCache.has(demoKey)) return;
  void getDemoTrackBlobUrl(demoKey, duration).catch(() => {});
}
