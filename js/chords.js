'use strict';

// スケール各度数のルートからの半音数（長調）
const DEGREE_SEMITONES = [0, 2, 4, 5, 7, 9, 11];

// 長調における各度数のデフォルトクオリティ
const DEGREE_QUALITY = ['M', 'm', 'm', 'M', 'M', 'm', 'dim'];

// 度数ラベル
const DEGREE_LABELS = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'];

// 音名（C=0）
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// クオリティ別インターバル [ルート, 3度, 5度]
const QUALITY_INTERVALS = {
  M:    [0, 4, 7],
  m:    [0, 3, 7],
  sus4: [0, 5, 7],
  aug:  [0, 4, 8],
  dim:  [0, 3, 6],
};

// Scaleモード時の各度数の7th（ルートからの半音数）
// I=Maj7, ii=m7, iii=m7, IV=Maj7, V=dom7, vi=m7, vii°=half-dim(m7)
const SCALE_7TH = [11, 10, 10, 11, 10, 10, 10];

// 並行短調（自然短音階）
const PAR_MINOR_SEMITONES = [0, 2, 3, 5, 7, 8, 10];
const PAR_MINOR_QUALITY   = ['m', 'dim', 'M', 'm', 'm', 'M', 'M'];
const PAR_MINOR_LABELS    = ['i', 'ii°', '♭III', 'iv', 'v', '♭VI', '♭VII'];
// i=m7, ii°=half-dim, ♭III=maj7, iv=m7, v=m7, ♭VI=maj7, ♭VII=dom7
const PAR_MINOR_7TH       = [10, 10, 11, 10, 10, 11, 10];

// クオリティ固定時の7th
const QUALITY_7TH = { M: 11, m: 10, sus4: 10, aug: 10, dim: 9 };

// テンション半音数（ルートから）
const TENSION_SEMITONES = { '9': 14, '11': 17, '13': 21 };

function resolveQuality(degree, quality, parMinor = false) {
  if (quality !== 'Scale') return quality;
  return parMinor ? PAR_MINOR_QUALITY[degree] : DEGREE_QUALITY[degree];
}

/**
 * コードのMIDIノート配列を返す
 * @param {number} degree   0-6 (I=0 … vii°=6)
 * @param {string} quality  'Scale'|'M'|'m'|'sus4'|'aug'|'dim'
 * @param {string} tension  'none'|'7'|'9'|'11'|'13'
 * @param {number} keyOffset キーのルート半音オフセット (C=0, D=2, …)
 * @returns {number[]} MIDIノート番号の配列
 */
function getChordNotes(degree, quality, tension, keyOffset, parMinor = false) {
  const semitones  = parMinor ? PAR_MINOR_SEMITONES : DEGREE_SEMITONES;
  const scale7th   = parMinor ? PAR_MINOR_7TH : SCALE_7TH;
  const resolvedQ  = resolveQuality(degree, quality, parMinor);
  const degSemitone = semitones[degree];

  const rootMidi = 48 + keyOffset + degSemitone;
  const intervals = QUALITY_INTERVALS[resolvedQ];

  // バスノート(1オクターブ下) + トライアド
  const notes = [
    rootMidi - 12,
    rootMidi,
    rootMidi + intervals[1],
    rootMidi + intervals[2],
  ];

  if (tension === '7') {
    const seventh = quality === 'Scale' ? scale7th[degree] : QUALITY_7TH[resolvedQ];
    notes.push(rootMidi + seventh);
  } else if (tension !== 'none') {
    notes.push(rootMidi + TENSION_SEMITONES[tension]);
  }

  return notes.sort((a, b) => a - b);
}

/**
 * コード名文字列を返す（ボタンのサブラベル用）
 */
function getChordName(degree, quality, tension, keyOffset, parMinor = false) {
  const semitones = parMinor ? PAR_MINOR_SEMITONES : DEGREE_SEMITONES;
  const resolvedQ = resolveQuality(degree, quality, parMinor);
  const rootSemitone = ((keyOffset + semitones[degree]) % 12 + 12) % 12;
  const root = NOTE_NAMES[rootSemitone];
  return root + _getChordSuffix(degree, quality, resolvedQ, tension, parMinor);
}

/**
 * 度数表記のコード名を返す (I, ii7, Isus4 など)
 */
function getDegreeName(degree, quality, tension, parMinor = false) {
  const resolvedQ = resolveQuality(degree, quality, parMinor);
  const labels = parMinor ? PAR_MINOR_LABELS : DEGREE_LABELS;
  let base = labels[degree];

  if (base.endsWith('°') && resolvedQ === 'dim') {
    base = base.slice(0, -1);
  }

  return base + _getChordSuffix(degree, quality, resolvedQ, tension, parMinor);
}

/**
 * コードの修飾部分（サフィックス）を計算する内部関数
 */
function _getChordSuffix(degree, quality, resolvedQ, tension, parMinor = false) {
  let suffix = '';
  
  // クオリティサフィックス
  if (resolvedQ === 'm')    suffix += 'm';
  else if (resolvedQ === 'aug')  suffix += 'aug';
  else if (resolvedQ === 'dim')  suffix += 'dim';

  // テンション
  if (tension === '7') {
    if (resolvedQ === 'sus4') {
      suffix += '7sus4';
    } else if (resolvedQ === 'M') {
      const scale7th = parMinor ? PAR_MINOR_7TH : SCALE_7TH;
      const isMaj7 = quality === 'Scale' && scale7th[degree] === 11;
      suffix += isMaj7 ? 'maj7' : '7';
    } else if (resolvedQ === 'dim') {
      suffix += '7';
    } else {
      suffix += '7';
    }
  } else if (tension === 'none') {
    if (resolvedQ === 'sus4') suffix += 'sus4';
  } else {
    if (resolvedQ === 'sus4') suffix += 'sus4';
    suffix += `add${tension}`;
  }
  
  return suffix;
}
