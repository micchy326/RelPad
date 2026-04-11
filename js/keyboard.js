'use strict';

// 白鍵の半音番号（C=0基準）
const WHITE_SEMITONES = new Set([0, 2, 4, 5, 7, 9, 11]);

// 相対度数ラベル（半音0〜11）
const DEGREE_LABELS_REL = [
  'I', '♭II', 'II', '♭III', 'III', 'IV',
  '♭V', 'V', '♭VI', 'VI', '♭VII', 'VII'
];

const NOTE_NAMES_KB = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];

class Keyboard {
  /**
   * @param {HTMLElement} container
   */
  constructor(container) {
    this.container = container;
    this.keyOffset = 0;       // キーのルート半音オフセット (C=0, G=7 …)
    this.displayMode = 'degree'; // 'degree' | 'note'
    this.litMidiClasses = new Set();
    this.targetKeySemitone = null;
    this._keys = [];
    this._render();
  }

  /** キー変更 — 鍵盤を再描画してルートをドの位置に */
  setKey(keyOffset) {
    this.keyOffset = ((keyOffset % 12) + 12) % 12;
    this.targetKeySemitone = null;
    this._render(); // スタートMIDIが変わるので全体を再描画
  }

  /** 表示モード切替 */
  setDisplayMode(mode) {
    this.displayMode = mode;
    this._updateLabels();
  }

  /** コードノートをハイライト */
  highlight(midiNotes) {
    this.litMidiClasses = new Set(midiNotes.map(n => ((n % 12) + 12) % 12));
    this._applyHighlight();
  }

  clearHighlight() {
    this.litMidiClasses = new Set();
    this._applyHighlight();
  }

  setTargetKey(semitone) {
    this.targetKeySemitone = semitone;
    this._applyHighlight();
  }

  // ────────────── private ──────────────

  _render() {
    // START_MIDIを12下げて、NUM_SEMIを48（4オクターブ）に。
    const START_MIDI = 36 + this.keyOffset;
    const NUM_SEMI  = 53;   // CDEまで (4オクターブ +α)
    
    // 白鍵の総数を数えて位置計算を正確にする
    let totalWhite = 0;
    for (let i = 0; i < NUM_SEMI; i++) {
        const midi = START_MIDI + i;
        const intervalFromRoot = ((midi % 12 - this.keyOffset) % 12 + 12) % 12;
        if (WHITE_SEMITONES.has(intervalFromRoot)) totalWhite++;
    }

    this.container.innerHTML = '';
    this._keys = [];

    // スクロール可能な中身をまとめるコンテナ
    const inner = document.createElement('div');
    inner.className = 'kb-inner';

    const whiteRow = document.createElement('div');
    whiteRow.className = 'kb-white-row';

    const blackOverlay = document.createElement('div');
    blackOverlay.className = 'kb-black-overlay';

    let wIdx = 0; // 白鍵カウント

    for (let i = 0; i < NUM_SEMI; i++) {
        const midi = START_MIDI + i;
        const semitone = midi % 12;
        const intervalFromRoot = ((semitone - this.keyOffset) % 12 + 12) % 12;
        const isWhite = WHITE_SEMITONES.has(intervalFromRoot);
        const key = { midi, semitone, isWhite, el: null };

        if (isWhite) {
            const el = this._makeWhiteKey(midi);
            whiteRow.appendChild(el);
            key.el = el;
            wIdx++;
        } else {
            const el = this._makeBlackKey(midi, wIdx, totalWhite);
            blackOverlay.appendChild(el);
            key.el = el;
        }

        this._keys.push(key);
    }

    inner.appendChild(whiteRow);
    inner.appendChild(blackOverlay);
    this.container.appendChild(inner);

    this._updateLabels();
    this._applyHighlight();

    // 描画後、中央付近（従来のオクターブ）へ自動スクロール
    setTimeout(() => {
        const scrollRange = this.container.scrollWidth - this.container.clientWidth;
        if (scrollRange > 0) {
            this.container.scrollLeft = scrollRange / 2;
        }
    }, 0);
  }

  _makeWhiteKey(midi) {
    const el = document.createElement('div');
    el.className = 'kb-wk';
    el.dataset.midi = midi;
    const span = document.createElement('span');
    span.className = 'kb-deg';
    el.appendChild(span);
    return el;
  }

  _makeBlackKey(midi, wIdx, totalWhite) {
    const el = document.createElement('div');
    el.className = 'kb-bk';
    el.dataset.midi = midi;
    el.style.left = `calc(${(wIdx / totalWhite * 100).toFixed(4)}% - var(--bk-half))`;
    const span = document.createElement('span');
    span.className = 'kb-deg';
    el.appendChild(span);
    return el;
  }

  _getLabel(semitone) {
    if (this.displayMode === 'note') {
      return NOTE_NAMES_KB[semitone];
    }
    const interval = ((semitone - this.keyOffset) % 12 + 12) % 12;
    return DEGREE_LABELS_REL[interval];
  }

  _updateLabels() {
    for (const key of this._keys) {
      const span = key.el.querySelector('.kb-deg');
      if (span) span.textContent = this._getLabel(key.semitone);
    }
  }

  _applyHighlight() {
    const rootSemitone = this.keyOffset;
    for (const key of this._keys) {
      key.el.classList.remove('kb-lit', 'kb-root', 'kb-target');
      if (this.litMidiClasses.has(key.semitone)) {
        key.el.classList.add('kb-lit');
      } else if (this.targetKeySemitone === key.semitone) {
        key.el.classList.add('kb-target');
      } else if (key.semitone === rootSemitone) {
        key.el.classList.add('kb-root');
      }
    }
  }
}
