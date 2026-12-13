import { EQ_BAND_FREQUENCIES } from '../data/eqPresets';

export interface AudioEngineCallbacks {
  onTimeUpdate: (currentTime: number, duration: number) => void;
  onEnded: () => void;
  onPlayStateChange: (state: 'playing' | 'paused' | 'stopped') => void;
  onError: (msg: string) => void;
}

/**
 * Full Web Audio API graph reproducing Winamp's signal chain:
 * HTMLAudioElement -> MediaElementSource -> Preamp Gain -> 10-Band Peaking EQ -> StereoPanner -> Master Volume -> Analyser -> Destination
 */
export class WinampAudioEngine {
  private audio: HTMLAudioElement;
  private ctx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private preampNode: GainNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private pannerNode: StereoPannerNode | null = null;
  private masterGainNode: GainNode | null = null;
  private analyserNode: AnalyserNode | null = null;

  private eqEnabled = true;
  private preampDb = 0;
  private bandGains: number[] = new Array(10).fill(0);
  private volume = 0.78;
  private balance = 0;
  private callbacks: AudioEngineCallbacks;
  private freqBuffer: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(128));
  private waveBuffer: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(256));
  private playRequestId = 0;
  private endedFiredForCurrentLoad = false;

  constructor(callbacks: AudioEngineCallbacks) {
    this.callbacks = callbacks;
    this.audio = document.createElement('audio');
    this.audio.preload = 'auto';
    this.audio.volume = 1;
    this.audio.setAttribute('playsinline', '');
    this.audio.style.display = 'none';
    if (typeof document !== 'undefined' && document.body) {
      document.body.appendChild(this.audio);
    }

    const triggerEndedOnce = () => {
      if (this.endedFiredForCurrentLoad) return;
      this.endedFiredForCurrentLoad = true;
      this.callbacks.onEnded();
    };

    this.audio.addEventListener('timeupdate', () => {
      const curr = this.audio.currentTime || 0;
      const dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
      this.callbacks.onTimeUpdate(curr, dur);
      if (this.audio.ended) {
        triggerEndedOnce();
      }
    });

    this.audio.addEventListener('loadedmetadata', () => {
      this.callbacks.onTimeUpdate(
        this.audio.currentTime || 0,
        Number.isFinite(this.audio.duration) ? this.audio.duration : 0
      );
    });

    this.audio.addEventListener('ended', () => {
      triggerEndedOnce();
    });

    this.audio.addEventListener('error', () => {
      if (this.audio.src) {
        this.callbacks.onError('Impossibile riprodurre questo file o flusso audio.');
      }
    });
  }

  private ensureGraph() {
    if (this.ctx) return;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    const source = ctx.createMediaElementSource(this.audio);
    const preamp = ctx.createGain();
    const panner = ctx.createStereoPanner();
    const masterGain = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.76;

    const filters = EQ_BAND_FREQUENCIES.map((freq) => {
      const f = ctx.createBiquadFilter();
      f.type = 'peaking';
      f.frequency.value = freq;
      f.Q.value = 1.4;
      f.gain.value = 0;
      return f;
    });

    let current: AudioNode = source;
    current.connect(preamp);
    current = preamp;

    for (const filter of filters) {
      current.connect(filter);
      current = filter;
    }

    current.connect(panner);
    panner.connect(masterGain);
    masterGain.connect(analyser);
    analyser.connect(ctx.destination);

    this.sourceNode = source;
    this.preampNode = preamp;
    this.eqFilters = filters;
    this.pannerNode = panner;
    this.masterGainNode = masterGain;
    this.analyserNode = analyser;

    this.freqBuffer = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    this.waveBuffer = new Uint8Array(new ArrayBuffer(analyser.fftSize));

    this.applyAudioParams();
  }

  private applyAudioParams() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.masterGainNode) {
      this.masterGainNode.gain.setTargetAtTime(this.volume, now, 0.015);
    }
    if (this.pannerNode) {
      this.pannerNode.pan.setTargetAtTime(this.balance, now, 0.015);
    }
    if (this.preampNode) {
      const linearPreamp = this.eqEnabled ? Math.pow(10, this.preampDb / 20) : 1;
      this.preampNode.gain.setTargetAtTime(linearPreamp, now, 0.02);
    }
    this.eqFilters.forEach((filter, idx) => {
      const gainVal = this.eqEnabled ? (this.bandGains[idx] ?? 0) : 0;
      filter.gain.setTargetAtTime(gainVal, now, 0.02);
    });
  }

  private waitForCanPlay(timeoutMs = 4000): Promise<void> {
    if (this.audio.readyState >= 2) return Promise.resolve();
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        this.audio.removeEventListener('canplay', done);
        this.audio.removeEventListener('loadeddata', done);
        this.audio.removeEventListener('error', done);
        window.clearTimeout(timer);
        resolve();
      };
      this.audio.addEventListener('canplay', done, { once: true });
      this.audio.addEventListener('loadeddata', done, { once: true });
      this.audio.addEventListener('error', done, { once: true });
      const timer = window.setTimeout(done, timeoutMs);
    });
  }

  async loadAndPlay(url: string, isRemoteUrl = false) {
    const reqId = ++this.playRequestId;
    this.endedFiredForCurrentLoad = false;

    this.ensureGraph();
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Continue attempting HTMLAudioElement playback
      }
    }
    if (reqId !== this.playRequestId) return;

    if (isRemoteUrl) {
      this.audio.crossOrigin = 'anonymous';
    } else {
      this.audio.removeAttribute('crossorigin');
    }

    const isSameSrc = this.audio.src === url;
    if (!isSameSrc) {
      this.audio.pause();
      this.audio.src = url;
      this.audio.currentTime = 0;
      this.audio.load();
    } else {
      // Always rewind to 0 so Repeat on a 1-track playlist or restarting the current song works reliably
      this.audio.currentTime = 0;
    }

    const attemptPlay = async (): Promise<boolean> => {
      try {
        if (this.ctx && this.ctx.state === 'suspended') {
          void this.ctx.resume();
        }
        await this.audio.play();
        return true;
      } catch {
        return false;
      }
    };

    let started = await attemptPlay();
    if (reqId !== this.playRequestId) return;

    // On mobile browsers & WebView, calling play() right after load() can reject before buffers are ready — wait for canplay and retry once
    if (!started) {
      await this.waitForCanPlay(3500);
      if (reqId !== this.playRequestId) return;
      started = await attemptPlay();
      if (reqId !== this.playRequestId) return;
    }

    this.callbacks.onPlayStateChange(started ? 'playing' : 'paused');
  }

  async play() {
    if (!this.audio.src) return;
    const reqId = ++this.playRequestId;
    if (this.audio.ended) {
      this.audio.currentTime = 0;
      this.endedFiredForCurrentLoad = false;
    }
    this.ensureGraph();
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Ignore resume failure
      }
    }
    if (reqId !== this.playRequestId) return;
    try {
      await this.audio.play();
      if (reqId !== this.playRequestId) return;
      this.callbacks.onPlayStateChange('playing');
    } catch {
      if (reqId !== this.playRequestId) return;
      this.callbacks.onPlayStateChange('paused');
    }
  }

  pause() {
    if (!this.audio.paused) {
      this.audio.pause();
      this.callbacks.onPlayStateChange('paused');
    } else if (this.audio.src && this.audio.currentTime > 0) {
      void this.play();
    }
  }

  stop() {
    this.playRequestId++;
    this.endedFiredForCurrentLoad = false;
    this.audio.pause();
    this.audio.currentTime = 0;
    this.callbacks.onPlayStateChange('stopped');
    this.callbacks.onTimeUpdate(0, Number.isFinite(this.audio.duration) ? this.audio.duration : 0);
  }

  seek(seconds: number) {
    if (!this.audio.src) return;
    const dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
    const clamped = Math.max(0, Math.min(dur || seconds, seconds));
    if (dur > 0 && clamped < dur - 0.25) {
      this.endedFiredForCurrentLoad = false;
    }
    this.audio.currentTime = clamped;
    this.callbacks.onTimeUpdate(clamped, dur);
  }

  setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGainNode && this.ctx) {
      this.masterGainNode.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.012);
    } else {
      this.audio.volume = this.volume;
    }
  }

  setBalance(bal: number) {
    this.balance = Math.max(-1, Math.min(1, bal));
    if (this.pannerNode && this.ctx) {
      this.pannerNode.pan.setTargetAtTime(this.balance, this.ctx.currentTime, 0.012);
    }
  }

  setEqEnabled(enabled: boolean) {
    this.eqEnabled = enabled;
    this.applyAudioParams();
  }

  setPreamp(db: number) {
    this.preampDb = Math.max(-12, Math.min(12, db));
    this.applyAudioParams();
  }

  setEqBand(index: number, db: number) {
    if (index < 0 || index >= 10) return;
    this.bandGains[index] = Math.max(-12, Math.min(12, db));
    this.applyAudioParams();
  }

  setAllEqBands(preamp: number, bands: number[]) {
    this.preampDb = Math.max(-12, Math.min(12, preamp));
    this.bandGains = bands.slice(0, 10).map((b) => Math.max(-12, Math.min(12, b)));
    this.applyAudioParams();
  }

  getFrequencyData(): Uint8Array {
    if (this.analyserNode) {
      this.analyserNode.getByteFrequencyData(this.freqBuffer);
    } else {
      this.freqBuffer.fill(0);
    }
    return this.freqBuffer;
  }

  getTimeDomainData(): Uint8Array {
    if (this.analyserNode) {
      this.analyserNode.getByteTimeDomainData(this.waveBuffer);
    } else {
      this.waveBuffer.fill(128);
    }
    return this.waveBuffer;
  }

  destroy() {
    this.playRequestId++;
    this.audio.pause();
    this.audio.src = '';
    if (this.audio.parentNode) {
      this.audio.parentNode.removeChild(this.audio);
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
