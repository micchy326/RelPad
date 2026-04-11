'use strict';

// ──────── キー名リスト ────────
const KEY_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const KEY_LABELS = ['C', 'C#', 'D', 'E♭', 'E', 'F', 'F#', 'G', 'A♭', 'A', 'B♭', 'B'];

// ──────── アプリ状態 ────────
const state = {
  keyOffset: 0,       // 0=C … 11=B
  quality: 'Scale',
  tension: 'none',
  timbre: 'piano',
  volume: 0.7,
  displayMode: 'degree',
  isSeventh: false,
  isParallelMinor: false,
  isMuted: false,
  isLayoutSwapped: false,
  chordButtons: [],
  clicheActive: false,
  clicheOffsets: { root: 0, third: 0, fifth: 0, seventh: 0 },
  clicheSourceDegree: null
};

function getEffectiveTension() {
  if (state.isSeventh) {
    if (state.tension === 'none') return '7';
    if (state.tension === '7') return 'none';
  }
  return state.tension;
}

const synth = new Synth();
let keyboard;
let tappedKeyOffset = null;

function updateQualityUI() {
  document.querySelectorAll('[data-quality]').forEach(c =>
    c.classList.toggle('on-q', c.dataset.quality === state.quality)
  );
}

function updateTensionUI() {
  document.querySelectorAll('[data-tension]').forEach(c =>
    c.classList.toggle('on', c.dataset.tension === state.tension)
  );
}

// ──────── 初期化 ────────
document.addEventListener('DOMContentLoaded', () => {
  // バージョン表示更新を最優先で実行
  const vDisp = document.getElementById('versionDisp');
  if (vDisp) vDisp.textContent = `v${APP_VERSION}`;

  keyboard = new Keyboard(document.getElementById('keyboard'));

  // 何もない場所でのダブルタップ拡大を防止
  // ※マルチタッチ拡大は viewport(user-scalable=no) と touch-action:none で抑制済み
  // ※e.preventDefault() on touchstart でマルチタッチ防止していたが、
  //   それが pointercancel を誘発して修飾チップが意図せず解除されるバグの原因だった
  let lastTouchEnd = 0;
  document.addEventListener('touchend', (e) => {
    const now = Date.now();
    if (now - lastTouchEnd <= 500) e.preventDefault();
    lastTouchEnd = now;
  }, { passive: false });

  buildKeySelect();
  updateAllChordLabels();
  bindEvents();

  state.chordButtons = Array.from(document.querySelectorAll('[data-degree]'));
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

  // クオリティ chip (同時押し前提のモメンタリー動作)
  document.querySelectorAll('[data-quality]').forEach(chip => {
    chip.addEventListener('pointerdown', e => {
      e.preventDefault();
      chip.setPointerCapture(e.pointerId);
      state.quality = chip.dataset.quality;
      updateQualityUI();
      updateAllChordLabels();
    });
    const release = (e) => {
      e.preventDefault();
      if (state.quality === chip.dataset.quality) {
        state.quality = 'Scale';
        updateQualityUI();
        updateAllChordLabels();
      }
    };
    chip.addEventListener('pointerup', release);
    chip.addEventListener('pointercancel', release);
    // ダブルタップでのズームをJSレベルでも防止
    chip.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  });

  // テンション chip (同時押し前提のモメンタリー動作)
  document.querySelectorAll('[data-tension]').forEach(chip => {
    chip.addEventListener('pointerdown', e => {
      e.preventDefault();
      chip.setPointerCapture(e.pointerId);
      state.tension = chip.dataset.tension;
      updateTensionUI();
      updateAllChordLabels();
    });
    const release = (e) => {
      e.preventDefault();
      if (state.tension === chip.dataset.tension) {
        state.tension = 'none';
        updateTensionUI();
        updateAllChordLabels();
      }
    };
    chip.addEventListener('pointerup', release);
    chip.addEventListener('pointercancel', release);
    chip.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  });

  // ミュートボタン (より確実にイベントを拾うため個別に詳細に定義)
  const muteBtn = document.getElementById('muteBtn');
  if (muteBtn) {
    const handleMuteDown = (e) => {
      e.preventDefault();
      try { muteBtn.setPointerCapture(e.pointerId); } catch(err) {}
      state.isMuted = true;
      synth.isMuted = true;
      synth.stopAll(true);
      muteBtn.classList.add('active');
    };
    const handleMuteUp = (e) => {
      e.preventDefault();
      state.isMuted = false;
      synth.isMuted = false;
      muteBtn.classList.remove('active');
    };
    muteBtn.addEventListener('pointerdown', handleMuteDown, {passive: false});
    muteBtn.addEventListener('pointerup', handleMuteUp, {passive: false});
    muteBtn.addEventListener('pointercancel', handleMuteUp, {passive: false});
    // touchstart も念のため明示的に抑制
    muteBtn.addEventListener('touchstart', e => {
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
  }

  // レイアウト入れ替え
  const swapBtn = document.getElementById('swapLayoutBtn');
  const padArea = document.querySelector('.pad-area');
  if (swapBtn && padArea) {
    swapBtn.addEventListener('click', () => {
      state.isLayoutSwapped = !state.isLayoutSwapped;
      padArea.classList.toggle('swapped', state.isLayoutSwapped);
    });
  }

  // 全画面切り替え (RequestFullscreen API) + 画面回転ロック
  const fsBtn = document.getElementById('fullscreenBtn');
  if (fsBtn) {
    fsBtn.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().then(() => {
          // 全画面時、可能なら横画面にロック
          if (screen.orientation && screen.orientation.lock) {
            screen.orientation.lock('landscape').catch(() => {});
          }
        }).catch(() => {});
      } else {
        if (document.exitFullscreen) {
          document.exitFullscreen();
        }
      }
    });
  }

  // 鍵盤タップ — 単音再生＆対象キー設定
  document.getElementById('keyboard').addEventListener('pointerdown', async e => {
    const key = e.target.closest('[data-midi]');
    if (!key) return;
    // e.preventDefault(); // ← スクロールを許可するためにコメントアウト
    await synth.ensureReady();
    const midi = parseInt(key.dataset.midi, 10);
    synth.playNote(midi);

    keyboard.clearHighlight(); // 和音の残り香を消す
    tappedKeyOffset = midi % 12;
    keyboard.setTargetKey(tappedKeyOffset);

    const applyBtn = document.getElementById('applyKeyBtn');
    const targetEl = document.getElementById('targetKeyName');
    if (targetEl) targetEl.textContent = KEY_LABELS[tappedKeyOffset];
    applyBtn.style.display = 'inline-block';
  });

  // 3和音/4和音 トグル
  const seventhToggle = document.getElementById('seventhToggle');
  if (seventhToggle) {
    seventhToggle.addEventListener('pointerdown', e => {
      e.preventDefault();
      state.isSeventh = !state.isSeventh;
      // UI更新
      seventhToggle.textContent = state.isSeventh ? '4和音' : '3和音';
      seventhToggle.classList.toggle('on', state.isSeventh);
      updateAllChordLabels();
    });
  }

  // キー適用ボタン機能
  document.getElementById('applyKeyBtn').addEventListener('click', () => {
    if (tappedKeyOffset === null) return;
    state.keyOffset = tappedKeyOffset;
    document.getElementById('keySelect').value = state.keyOffset;
    keyboard.setKey(state.keyOffset);
    updateAllChordLabels();
    document.getElementById('applyKeyBtn').style.display = 'none';
    tappedKeyOffset = null;
  });

  // 並行短調モード（モメンタリー）
  const parMinorBtn = document.getElementById('parallelMinorBtn');
  if (parMinorBtn) {
    parMinorBtn.addEventListener('pointerdown', e => {
      e.preventDefault();
      parMinorBtn.setPointerCapture(e.pointerId);
      state.isParallelMinor = true;
      parMinorBtn.classList.add('on-par');
      updateAllChordLabels();
    });
    const releasePar = (e) => {
      e.preventDefault();
      state.isParallelMinor = false;
      parMinorBtn.classList.remove('on-par');
      updateAllChordLabels();
    };
    parMinorBtn.addEventListener('pointerup', releasePar);
    parMinorBtn.addEventListener('pointercancel', releasePar);
    parMinorBtn.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  }

  // 転調サポート (Modulation Cluster)
  document.querySelectorAll('[data-mod]').forEach(btn => {
    btn.addEventListener('pointerdown', e => {
      e.preventDefault();
      const diff = parseInt(btn.dataset.mod, 10);
      state.keyOffset = ((state.keyOffset + diff) % 12 + 12) % 12;
      
      // UI更新
      document.getElementById('keySelect').value = state.keyOffset;
      keyboard.setKey(state.keyOffset);
      updateAllChordLabels();
    });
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

  // クリシェトグル
  const clicheChip = document.getElementById('clicheChip');
  if (clicheChip) {
    clicheChip.addEventListener('pointerdown', e => {
      e.preventDefault();
      toggleClicheMode();
    });
  }

  // クリシェ調整ボタン
  document.querySelectorAll('.cliche-btn').forEach(btn => {
    btn.addEventListener('pointerdown', e => {
      e.preventDefault();
      const part = btn.dataset.part; // '0','1','2' (root, 3rd, 5th)
      const dir = parseInt(btn.dataset.dir, 10);
      const map = { '0': 'root', '1': 'third', '2': 'fifth', '3': 'seventh' };
      state.clicheOffsets[map[part]] += dir;

      // 現在のコードを再発音
      if (state.clicheSourceDegree !== null) {
        const targetBtn = state.chordButtons.find(b => parseInt(b.dataset.degree) === state.clicheSourceDegree);
        if (targetBtn) triggerChord(targetBtn, true);
      }
    });
  });
}

function toggleClicheMode() {
  state.clicheActive = !state.clicheActive;
  const chip = document.getElementById('clicheChip');
  chip.classList.toggle('on', state.clicheActive);

  // クラスター表示切り替え
  document.getElementById('viewNormal').style.display = state.clicheActive ? 'none' : 'grid';
  document.getElementById('viewCliche').style.display = state.clicheActive ? 'grid' : 'none';

  if (!state.clicheActive) resetCliche();
}

function resetCliche() {
  state.clicheOffsets = { root: 0, third: 0, fifth: 0 };
  state.clicheSourceDegree = null;
}

async function triggerChord(btn, isClicheUpdate = false) {
  const degree = parseInt(btn.dataset.degree, 10);
  const t0 = performance.now();

  // クリシェリセット条件：自分自身を再度叩く場合を除き、別のコードを弾いたら数値のみリセット
  // （ユーザー要望によりモード自体は維持）
  if (!isClicheUpdate && state.clicheActive && degree !== state.clicheSourceDegree) {
    state.clicheOffsets = { root: 0, third: 0, fifth: 0, seventh: 0 };
  }

  // AudioContext 初期化（初回 or resume）
  await synth.ensureReady();

  const effTension = getEffectiveTension();
  let notes = getChordNotes(degree, state.quality, effTension, state.keyOffset, state.isParallelMinor);

  if (state.clicheActive) {
    state.clicheSourceDegree = degree;
    
    // 7th の操作があるのに音が足りない場合、デフォの 7th を補完
    if (state.clicheOffsets.seventh !== 0 && notes.length <= 4) {
      // getChordNotes と同じ計算で 7th を追加
      const semitones = state.isParallelMinor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
      const scale7th = state.isParallelMinor ? [10, 10, 11, 10, 10, 11, 10] : [11, 10, 10, 11, 10, 10, 10];
      const rootMidi = 48 + state.keyOffset + semitones[degree];
      const fourthNote = rootMidi + scale7th[degree];
      notes.push(fourthNote);
      notes.sort((a, b) => a - b);
    }

    // getChordNotes は [Bass, Root, 3rd, 5th...] を返すので
    if (notes[0] !== undefined) notes[0] += state.clicheOffsets.root;
    if (notes[1] !== undefined) notes[1] += state.clicheOffsets.root;
    if (notes[2] !== undefined) notes[2] += state.clicheOffsets.third;
    if (notes[3] !== undefined) notes[3] += state.clicheOffsets.fifth;
    if (notes[4] !== undefined) notes[4] += state.clicheOffsets.seventh;
  }

  synth.playChord(notes);
  keyboard.highlight(notes);

  // 遅延表示（JS処理時間のみ、音声遅延は含まない目安値）
  const ms = (performance.now() - t0).toFixed(1);
  const el = document.getElementById('latencyDisp');
  if (el) el.textContent = `JS: ${ms}ms`;

  // ボタンのアクティブ表示 (キャッシュを利用)
  state.chordButtons.forEach(b => b.classList.remove('playing'));
  btn.classList.add('playing');
}

// ──────── ラベル更新 ────────
function updateAllChordLabels() {
  const effTension = getEffectiveTension();
  document.querySelectorAll('[data-degree]').forEach(btn => {
    const degree = parseInt(btn.dataset.degree, 10);
    const numEl = btn.querySelector('.cbtn-num');
    const nameEl = btn.querySelector('.cbtn-name');

    if (numEl) {
      const dName = getDegreeName(degree, state.quality, effTension, state.isParallelMinor);
      numEl.textContent = dName;
      numEl.classList.toggle('long-text', dName.length > 5);
      numEl.classList.toggle('extra-long-text', dName.length > 8);
    }
    if (nameEl) {
      const cName = getChordName(degree, state.quality, effTension, state.keyOffset, state.isParallelMinor);
      nameEl.textContent = cName;
      nameEl.classList.toggle('long-text', cName.length > 8);
    }
    // デフォルトクオリティに合わせてボーダー色クラスを更新
    btn.classList.remove('cbtn-maj', 'cbtn-min', 'cbtn-dim');
    const dq = (state.isParallelMinor ? PAR_MINOR_QUALITY : DEGREE_QUALITY)[degree];
    btn.classList.add(dq === 'M' ? 'cbtn-maj' : dq === 'm' ? 'cbtn-min' : 'cbtn-dim');
  });
}
