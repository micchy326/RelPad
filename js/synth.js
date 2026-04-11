'use strict';

class Synth {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.reverb = null;
    this.reverbGain = null;
    this._timbre = 'piano';
    this._volume = 0.7;
    
    this._samples = {};
    this._loading = {};
    
    this._activeVoices = [];
    this._singleNoteVoices = [];
    
    this._instrMap = {
      'piano':   'acoustic_grand_piano',
      'eguitar': 'overdriven_guitar',
      'aguitar': 'acoustic_guitar_steel',
      'eguitar_muted': 'electric_guitar_muted'
    };
    this.isMuted = false;
  }

  async init() {
    if (this.ctx) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)({
        latencyHint: 'interactive',
      });

      // シンプルな回路: Voices -> masterGain -> destination
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this._volume, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);

      this.reverb = await this._buildReverb();

      const silentBuf = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      const silentSrc = this.ctx.createBufferSource();
      silentSrc.buffer = silentBuf;
      silentSrc.connect(this.ctx.destination);
      silentSrc.start();

      Object.keys(this._instrMap).forEach(key => this._loadInstrument(key));

      // タブ・アプリ復帰時に AudioContext を自動 resume
      // visibilitychange: タブ切り替え
      // pageshow: iOS Safari でのアプリ切り替え復帰
      // focus: ウィンドウへのフォーカス復帰
      const tryResume = () => {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
      };
      document.addEventListener('visibilitychange', () => { if (!document.hidden) tryResume(); });
      window.addEventListener('pageshow', tryResume);
      window.addEventListener('focus', tryResume);
    } catch (e) { console.error("[Synth] Init failed", e); }
  }

  async _buildReverb() {
    try {
      const convolver = this.ctx.createConvolver();
      const sr = this.ctx.sampleRate;
      const len = Math.round(sr * 2.0);
      const buf = this.ctx.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        let prev = 0;
        for (let i = 0; i < len; i++) {
          const env = Math.exp(-i / (len * 0.2));
          const val = (Math.random() * 2 - 1) * env;
          d[i] = (val + prev) * 0.5;
          prev = val;
        }
      }
      convolver.buffer = buf;
      const reverbOut = this.ctx.createGain();
      reverbOut.gain.value = 0.25; // 響きの豊かさを維持
      
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3500;
      
      convolver.connect(lp);
      lp.connect(reverbOut);
      reverbOut.connect(this.masterGain);
      this.reverbGain = reverbOut;
      return convolver;
    } catch (e) { return null; }
  }

  set volume(v) {
    this._volume = v;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.01);
    }
  }

  set timbre(v) {
    this._timbre = v;
    this._loadInstrument(v);
  }
  get timbre() { return this._timbre; }

  async ensureReady() {
    if (!this.ctx) await this.init();
    // state が 'running' でも iOS Safari はアプリ切り替え後に無音になることがある。
    // resume() は動作中の ctx への呼び出しは即時 no-op なので毎回呼んで問題なし。
    else await this.ctx.resume().catch(() => {});
    try {
      const loads = [this._loadInstrument(this._timbre)];
      if (this._timbre === 'eguitar') loads.push(this._loadInstrument('eguitar_muted'));
      await Promise.race([
        Promise.all(loads),
        new Promise(resolve => setTimeout(resolve, 3000))
      ]);
    } catch (e) {}
  }

  _loadInstrument(name) {
    const internalName = this._instrMap[name] || name;
    if (this._samples[internalName]) return Promise.resolve(this._samples[internalName]);
    if (this._loading[internalName]) return this._loading[internalName];
    this._loading[internalName] = (async () => {
      try {
        const url = `https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/${internalName}-mp3.js`;
        const response = await fetch(url);
        const text = await response.text();
        const firstAudio = text.indexOf('data:audio');
        if (firstAudio === -1) throw new Error("No data");
        const start = text.lastIndexOf('{', firstAudio);
        const end = text.lastIndexOf('}');
        let jsonRaw = text.substring(start, end + 1).replace(/,\s*}/g, '}');
        const data = JSON.parse(jsonRaw);
        const buffers = {};
        const entries = Object.entries(data);
        for (let i = 0; i < entries.length; i++) {
          const [noteName, dataUri] = entries[i];
          const midi = this._noteToMidi(noteName);
          buffers[midi] = await this._decodeBase64(dataUri);
          if (i % 40 === 0) await new Promise(r => setTimeout(r, 1));
        }
        this._samples[internalName] = buffers;
        return buffers;
      } catch(e) { return null; } finally { delete this._loading[internalName]; }
    })();
    return this._loading[internalName];
  }

  async _decodeBase64(dataUri) {
    try {
      const base64 = dataUri.split(',')[1].trim();
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return await new Promise((resolve, reject) => { this.ctx.decodeAudioData(bytes.buffer, resolve, reject); });
    } catch (e) { return null; }
  }

  _noteToMidi(note) {
    const map = { C: 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11 };
    const match = note.match(/([A-G])([b#]?)(\d)/);
    if (!match) return 60;
    let base = map[match[1]];
    if (match[2] === 'b') base -= 1;
    if (match[2] === '#') base += 1;
    const oct = parseInt(match[3], 10);
    return (oct + 1) * 12 + base;
  }

  playNote(midi) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this._stopVoices(this._singleNoteVoices, now);
    this._singleNoteVoices = [];
    const v = this._voice(midi, 0.78, now); // コード(0.65)より20%増し
    if (v) this._singleNoteVoices.push(v);
  }

  playChord(midiNotes) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const strum = (this._timbre !== 'piano') ? 0.015 : 0;
    this._stopVoices(this._activeVoices, now);
    this._activeVoices = [];
    midiNotes.forEach((midi, i) => {
      const v = this._voice(midi, 0.65, now + i * strum);
      if (v) this._activeVoices.push(v);
    });
  }

  _voice(midi, velocity, time) {
    let instrKey = this._timbre;
    if (this.isMuted && this._timbre === 'eguitar') {
      instrKey = 'eguitar_muted';
    }
    const internalName = this._instrMap[instrKey];
    const bank = this._samples[internalName];
    
    // 各楽器をさらに1.5倍ブースト (Piano: 5.0->7.5, Others: 3.8->5.7)
    const gainNormalization = (this._timbre === 'piano') ? 7.5 : 5.7;
    const effectiveVelocity = velocity * gainNormalization;

    if (bank && bank[midi]) { return this._playSample(bank[midi], effectiveVelocity, time, (instrKey === 'eguitar_muted')); }
    return this._playFallbackSynth(midi, effectiveVelocity, time);
  }

  stopAll(immediate = false) {
    const now = this.ctx ? this.ctx.currentTime : performance.now() / 1000;
    const fade = immediate ? 0.015 : 0.04;
    this._stopVoices(this._activeVoices, now, fade);
    this._stopVoices(this._singleNoteVoices, now, fade);
    this._activeVoices = [];
    this._singleNoteVoices = [];
    
    // リバーブの余韻も急峻に落とす
    if (this.reverbGain) {
      this.reverbGain.gain.cancelScheduledValues(now);
      this.reverbGain.gain.setTargetAtTime(0, now, fade);
      // しばらくして元の値(0.25)に戻す準備
      this.reverbGain.gain.setTargetAtTime(0.25, now + 0.1, 0.2);
    }
  }

  _playSample(buffer, velocity, time, isRealMuteSample = false) {
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const gainNode = this.ctx.createGain();
    gainNode.gain.setValueAtTime(0, time);
    // アタック (0.01s)
    gainNode.gain.linearRampToValueAtTime(velocity, time + 0.01);
    
    // リリーズ/ディケイ
    // 実ミュート音源の場合は音源自体の減衰を活かすため少し長めに設定
    const releaseTime = isRealMuteSample ? 0.35 : (this.isMuted ? 0.12 : (this._timbre === 'piano' ? 1.2 : 1.5));
    gainNode.gain.setTargetAtTime(0, time + 0.02, releaseTime);
    
    source.connect(gainNode);
    gainNode.connect(this.masterGain);
    if (this.reverb) gainNode.connect(this.reverb);
    source.start(time);
    source.stop(time + (this.isMuted ? 1.5 : 8.0));
    return { source, gain: gainNode };
  }

  _playFallbackSynth(midi, velocity, time) {
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const osc = this.ctx.createOscillator();
    osc.type = this._timbre === 'piano' ? 'sine' : 'sawtooth';
    osc.frequency.value = freq;
    const gainNode = this.ctx.createGain();
    gainNode.gain.setValueAtTime(0, time);
    gainNode.gain.linearRampToValueAtTime(velocity * 0.4, time + 0.01);
    const releaseTime = this.isMuted ? 0.1 : 0.6;
    gainNode.gain.setTargetAtTime(0, time + 0.02, releaseTime);
    osc.connect(gainNode);
    gainNode.connect(this.masterGain);
    if (this.reverb) gainNode.connect(this.reverb);
    osc.start(time); osc.stop(time + 2.1);
    return { source: osc, gain: gainNode };
  }

  _stopVoices(voices, time, fade = 0.05) {
    for (const v of voices) {
      if (!v || !v.gain) continue;
      try {
        const param = v.gain.gain; // GainNode.gain (AudioParam)
        param.cancelScheduledValues(time);
        param.setValueAtTime(param.value, time);
        param.setTargetAtTime(0, time, 0.01); // 確実に消音
        v.source.stop(time + 0.1);
      } catch(e) {}
    }
  }
}
