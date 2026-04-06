'use strict';

// ──────── キー名リスト ────────
const KEY_NAMES  = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const KEY_LABELS = ['C','C#','D','E♭','E','F','F#','G','A♭','A','B♭','B'];

// ──────── アプリ状態 ────────
const state = {
  keyOffset:   0,       // 0=C … 11=B
  quality:     'Scale',
  tension:     'none',
  timbre:      'piano',
  volume:      0.7,
  displayMode: 'degree',
};

const synth = new Synth();
let keyboard;
let currentDegree = null;

// ──────── 初期化 ────────
document.addEventListener('DOMContentLoaded', () => {
  keyboard = new Keyboard(document.getElementById('keyboard'));

  buildKeySelect();
  updateAllChordLabels();
  bindEvents();
});

function buildKeySelect() {
  const sel = document.getElementById('keySelect');
  KEY_LABELS.forEach((label, i) => {
    const opt = document.createElement('option');
    opt.value = i;
    opt.textContent = label;
    sel.appendChild(opt);
  });
}

// ──────── イベント ────────
function bindEvents() {
  // キー選択
  document.getElementById('keySelect').addEventListener('change', e => {
    state.keyOffset = parseInt(e.target.value, 10);
    keyboard.setKey(state.keyOffset);
    updateAllChordLabels();
  });

  // 音色
  document.getElementById('timbreSelect').addEventListener('change', e => {
    state.timbre = e.target.value;
    synth.timbre = state.timbre;
  });

  // 音量
  document.getElementById('volumeRange').addEventListener('input', e => {
    state.volume = parseFloat(e.target.value);
    synth.volume = state.volume;
  });

  // 表示切替（度数 / 音名）
  document.querySelectorAll('[data-display]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.displayMode = btn.dataset.display;
      document.querySelectorAll('[data-display]').forEach(b =>
        b.classList.toggle('on', b.dataset.display === state.displayMode)
      );
      keyboard.setDisplayMode(state.displayMode);
    });
  });

  // クオリティ chip
  document.querySelectorAll('[data-quality]').forEach(chip => {
    chip.addEventListener('click', () => {
      state.quality = chip.dataset.quality;
      document.querySelectorAll('[data-quality]').forEach(c =>
        c.classList.toggle('on-q', c.dataset.quality === state.quality)
      );
      updateAllChordLabels();
    });
  });

  // テンション chip
  document.querySelectorAll('[data-tension]').forEach(chip => {
    chip.addEventListener('click', () => {
      state.tension = chip.dataset.tension;
      document.querySelectorAll('[data-tension]').forEach(c =>
        c.classList.toggle('on', c.dataset.tension === state.tension)
      );
      updateAllChordLabels();
    });
  });

  // 鍵盤タップ — 単音再生
  document.getElementById('keyboard').addEventListener('pointerdown', async e => {
    const key = e.target.closest('[data-midi]');
    if (!key) return;
    e.preventDefault();
    await synth.ensureReady();
    synth.timbre = state.timbre;
    synth.volume = state.volume;
    synth.playNote(parseInt(key.dataset.midi, 10));
  });

  // コードボタン — pointerdown で最速発火
  document.querySelectorAll('[data-degree]').forEach(btn => {
    btn.addEventListener('pointerdown', async e => {
      e.preventDefault();
      await triggerChord(btn);
    });
    // passive:false で touchstart のデフォルト動作（スクロール等）を抑制
    btn.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  });
}

// ──────── 演奏 ────────
async function triggerChord(btn) {
  const degree = parseInt(btn.dataset.degree, 10);
  const t0 = performance.now();

  // AudioContext 初期化（初回 or resume）
  await synth.ensureReady();
  synth.timbre = state.timbre;
  synth.volume  = state.volume;

  const notes = getChordNotes(degree, state.quality, state.tension, state.keyOffset);
  synth.playChord(notes);
  keyboard.highlight(notes);

  // 遅延表示（JS処理時間のみ、音声遅延は含まない目安値）
  const ms = (performance.now() - t0).toFixed(1);
  const el = document.getElementById('latencyDisp');
  if (el) el.textContent = `JS: ${ms}ms`;

  // ボタンのアクティブ表示
  document.querySelectorAll('[data-degree]').forEach(b => b.classList.remove('playing'));
  btn.classList.add('playing');
  currentDegree = degree;
}

// ──────── ラベル更新 ────────
function updateAllChordLabels() {
  document.querySelectorAll('[data-degree]').forEach(btn => {
    const degree = parseInt(btn.dataset.degree, 10);
    const nameEl = btn.querySelector('.cbtn-name');
    if (nameEl) {
      nameEl.textContent = getChordName(degree, state.quality, state.tension, state.keyOffset);
    }
    // デフォルトクオリティに合わせてボーダー色クラスを更新
    btn.classList.remove('cbtn-maj', 'cbtn-min', 'cbtn-dim');
    const dq = DEGREE_QUALITY[degree];
    btn.classList.add(dq === 'M' ? 'cbtn-maj' : dq === 'm' ? 'cbtn-min' : 'cbtn-dim');
  });
}
