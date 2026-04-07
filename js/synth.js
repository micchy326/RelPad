'use strict';

class Synth {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.reverb = null;
    this.timbre = 'piano';
    this._volume = 0.7;
    this._activeGains = [];
    this._singleNoteGains = [];
  }

  async init() {
    this.ctx = new (window.AudioContext || window.webkitAudioContext)({
      latencyHint: 'interactive',
    });

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this._volume;
    this.masterGain.connect(this.ctx.destination);

    this.reverb = await this._buildReverb();

    // iOS Safari 解除用サイレントバッファ
    const silentBuf = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
    const silentSrc = this.ctx.createBufferSource();
    silentSrc.buffer = silentBuf;
    silentSrc.connect(this.ctx.destination);
    silentSrc.start();
  }

  async _buildReverb() {
    const convolver = this.ctx.createConvolver();
    const sr = this.ctx.sampleRate;
    const len = Math.round(sr * 1.5);
    const buf = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
      }
    }
    convolver.buffer = buf;

    const reverbOut = this.ctx.createGain();
    reverbOut.gain.value = 0.12;
    convolver.connect(reverbOut);
    reverbOut.connect(this.masterGain);
    return convolver;
  }

  set volume(v) {
    this._volume = v;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.01);
    }
  }

  async ensureReady() {
    if (!this.ctx) await this.init();
    else if (this.ctx.state === 'suspended') await this.ctx.resume();
  }

  /** 単音再生（鍵盤タップ用。和音にならないように前の音を消す） */
  playNote(midi) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // 前の単音をフェードアウトして音がつながらないようにする
    for (const g of this._singleNoteGains) {
      try {
        g.gain.cancelScheduledValues(now);
        g.gain.setValueAtTime(g.gain.value, now);
        g.gain.setTargetAtTime(0, now, 0.04);
      } catch (e) {}
    }
    this._singleNoteGains = [];

    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const outGain = this._playNote(freq, 0.65, now);
    if (outGain) this._singleNoteGains.push(outGain);
  }

  playChord(midiNotes) {
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const strum = this.timbre !== 'piano' ? 0.013 : 0;

    // 前のコードをすばやくフェードアウト
    for (const g of this._activeGains) {
      try {
        g.gain.cancelScheduledValues(now);
        g.gain.setValueAtTime(g.gain.value, now);
        g.gain.setTargetAtTime(0, now, 0.04);
      } catch (e) {}
    }
    this._activeGains = [];

    midiNotes.forEach((note, i) => {
      const freq = 440 * Math.pow(2, (note - 69) / 12);
      const outGain = this._playNote(freq, 0.72, now + i * strum);
      if (outGain) this._activeGains.push(outGain);
    });
  }

  _playNote(freq, velocity, time) {
    switch (this.timbre) {
      case 'piano':   return this._piano(freq, velocity, time);
      case 'eguitar': return this._electricGuitar(freq, velocity, time);
      case 'aguitar': return this._acousticGuitar(freq, velocity, time);
    }
  }

  // ──────── ピアノ：倍音重ね + 独立Decay ────────
  _piano(freq, velocity, time) {
    const ctx = this.ctx;
    const harmonics = [
      { ratio: 1,    amp: 0.70, decay: 2.8 },
      { ratio: 2,    amp: 0.22, decay: 1.0 },
      { ratio: 3,    amp: 0.12, decay: 0.55 },
      { ratio: 4,    amp: 0.07, decay: 0.30 },
      { ratio: 4.98, amp: 0.03, decay: 0.18 }, // 非整数倍音（ピアノらしさ）
    ];

    const outGain = ctx.createGain();
    outGain.gain.setValueAtTime(velocity, time);
    outGain.gain.exponentialRampToValueAtTime(0.001, time + 3.5);
    outGain.connect(this.masterGain);
    outGain.connect(this.reverb);

    harmonics.forEach(({ ratio, amp, decay }) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq * ratio;

      const g = ctx.createGain();
      g.gain.setValueAtTime(amp, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      osc.connect(g);
      g.connect(outGain);
      osc.start(time);
      osc.stop(time + decay + 0.05);
    });

    return outGain;
  }

  // ──────── エレキギター：ノコギリ波 + 軽ディストーション ────────
  _electricGuitar(freq, velocity, time) {
    const ctx = this.ctx;
    const dur = 1.2, rel = 0.35;

    const outGain = ctx.createGain();
    outGain.gain.setValueAtTime(0, time);
    outGain.gain.linearRampToValueAtTime(velocity * 0.45, time + 0.003);
    outGain.gain.exponentialRampToValueAtTime(velocity * 0.17, time + 0.14);
    outGain.gain.setValueAtTime(velocity * 0.17, time + dur);
    outGain.gain.exponentialRampToValueAtTime(0.001, time + dur + rel);
    outGain.connect(this.masterGain);

    const ws = ctx.createWaveShaper();
    ws.curve = this._getDistCurve(25);
    ws.oversample = '2x';

    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = Math.min(freq * 5.5, 4200);
    filt.Q.value = 1.8;

    const mix = ctx.createGain();
    mix.gain.value = 0.5;
    mix.connect(ws);
    ws.connect(filt);
    filt.connect(outGain);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = freq;

    const osc2 = ctx.createOscillator();
    osc2.type = 'square';
    osc2.frequency.value = freq;
    osc2.detune.value = -5; // わずかにデチューン

    osc1.connect(mix);
    osc2.connect(mix);
    osc1.start(time); osc2.start(time);
    osc1.stop(time + dur + rel + 0.1);
    osc2.stop(time + dur + rel + 0.1);

    return outGain;
  }

  // ──────── アコースティックギター：減算合成による安定したシミュレーション ────────
  _acousticGuitar(freq, velocity, time) {
    const ctx = this.ctx;
    
    const outGain = ctx.createGain();
    outGain.gain.setValueAtTime(0, time);
    outGain.gain.linearRampToValueAtTime(velocity, time + 0.005);
    outGain.gain.exponentialRampToValueAtTime(0.001, time + 3.0);
    outGain.connect(this.masterGain);
    outGain.connect(this.reverb);

    // 弦の倍音構成に近いオシレーター
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = freq;

    // ピックが当たるアタック感と高域の減衰シミュレーション
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.Q.value = 1.2;
    // アタック時に開き、急速に閉じる
    filt.frequency.setValueAtTime(Math.min(freq * 8, 10000), time);
    filt.frequency.exponentialRampToValueAtTime(freq * 1.5, time + 0.3);
    filt.frequency.exponentialRampToValueAtTime(freq * 0.8, time + 2.0);

    osc.connect(filt);
    filt.connect(outGain);
    
    // 少しボディの鳴りを足すためのもう１つのオシレーター（基音強調）
    const oscSub = ctx.createOscillator();
    oscSub.type = 'sine';
    oscSub.frequency.value = freq;
    
    const subGain = ctx.createGain();
    subGain.gain.value = 0.5;
    oscSub.connect(subGain);
    subGain.connect(outGain);

    osc.start(time);
    oscSub.start(time);
    osc.stop(time + 3.1);
    oscSub.stop(time + 3.1);

    return outGain;
  }

  _getDistCurve(amount) {
    if (!this._distCurveCache) {
      const n = 256;
      const curve = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i * 2) / n - 1;
        curve[i] = (Math.PI + amount) * x / (Math.PI + amount * Math.abs(x));
      }
      this._distCurveCache = curve;
    }
    return this._distCurveCache;
  }
}
