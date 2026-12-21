const onsets = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const codas = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';
const doubleCodas = new Map(Object.entries({
  ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ',
  ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ',
}));
// The seven surface codas. Context-dependent lexical exceptions are outside this model.
const surfaceCoda = new Map(Object.entries({
  ㄱ: 'ㄱ', ㄲ: 'ㄱ', ㄳ: 'ㄱ', ㄴ: 'ㄴ', ㄵ: 'ㄴ', ㄶ: 'ㄴ', ㄷ: 'ㄷ',
  ㄹ: 'ㄹ', ㄺ: 'ㄱ', ㄻ: 'ㅁ', ㄼ: 'ㄹ', ㄽ: 'ㄹ', ㄾ: 'ㄹ', ㄿ: 'ㅂ', ㅀ: 'ㄹ',
  ㅁ: 'ㅁ', ㅂ: 'ㅂ', ㅄ: 'ㅂ', ㅅ: 'ㄷ', ㅆ: 'ㄷ', ㅇ: 'ㅇ', ㅈ: 'ㄷ',
  ㅊ: 'ㄷ', ㅋ: 'ㄱ', ㅌ: 'ㄷ', ㅍ: 'ㅂ', ㅎ: 'ㄷ',
}));
const aspirated = new Map(Object.entries({ ㄱ: 'ㅋ', ㄷ: 'ㅌ', ㅂ: 'ㅍ', ㅈ: 'ㅊ' }));
const nasal = new Map(Object.entries({ ㄱ: 'ㅇ', ㄷ: 'ㄴ', ㅂ: 'ㅁ' }));
const tense = new Map(Object.entries({ ㄱ: 'ㄲ', ㄷ: 'ㄸ', ㅂ: 'ㅃ', ㅅ: 'ㅆ', ㅈ: 'ㅉ' }));
const palatal = new Map(Object.entries({ ㄷ: 'ㅈ', ㅌ: 'ㅊ' }));
const iVowel = '\u1175';

type Syllable = { onset: string; vowel: string; coda: string };

function applyBoundary(left: Syllable, right: Syllable) {
  const { coda } = left;
  if (!coda) return;
  const cluster = doubleCodas.get(coda);

  if (right.onset === 'ㅇ' && coda !== 'ㅇ') {
    // The last consonant moves before a vowel. A final ㅎ drops, including in ㄶ/ㅀ.
    const moving = cluster?.[1] === 'ㅎ' ? cluster[0] : cluster?.[1] ?? coda;
    left.coda = cluster && cluster[1] !== 'ㅎ' ? cluster[0] : '';
    if (moving !== 'ㅎ') right.onset = right.vowel === iVowel ? palatal.get(moving) ?? moving : moving;
    // The ㅅ in a split double coda is tense, as in 값이 [갑씨].
    if (cluster?.[1] === 'ㅅ') right.onset = 'ㅆ';
    return;
  }

  const neutral = surfaceCoda.get(coda) ?? coda;
  if (coda === 'ㅎ' || cluster?.[1] === 'ㅎ') {
    const next = aspirated.get(right.onset) ?? (right.onset === 'ㅅ' ? 'ㅆ' : undefined);
    if (next) {
      left.coda = cluster?.[0] ?? '';
      right.onset = next;
      return;
    }
  }
  if (right.onset === 'ㅎ') {
    const next = coda === 'ㅈ' || coda === 'ㅊ' || (coda === 'ㄷ' && right.vowel === iVowel)
      ? 'ㅊ' : aspirated.get(neutral);
    if (next) {
      left.coda = '';
      right.onset = next;
      return;
    }
  }
  if (right.onset === 'ㄴ' || right.onset === 'ㅁ') {
    left.coda = nasal.get(neutral) ?? neutral;
  } else {
    left.coda = coda === 'ㄺ' && right.onset === 'ㄱ' ? 'ㄹ' : neutral;
    if (nasal.has(neutral)) right.onset = tense.get(right.onset) ?? right.onset;
  }
}

// Keep word boundaries: some sound changes depend on morphology and cannot be inferred here.
export function normalizeKoreanPronunciation(text: string): string {
  return text.normalize('NFC').replace(/[가-힣]+/gu, (word) => {
    const syllables = Array.from(word, (letter): Syllable => {
      const [onset, vowel, coda] = letter.normalize('NFD');
      return {
        onset: onsets[onset.charCodeAt(0) - 0x1100],
        vowel,
        coda: coda ? codas[coda.charCodeAt(0) - 0x11a7] : '',
      };
    });
    for (let index = 1; index < syllables.length; index++) {
      applyBoundary(syllables[index - 1], syllables[index]);
    }
    const final = syllables[syllables.length - 1];
    final.coda = surfaceCoda.get(final.coda) ?? final.coda;
    return syllables.map(({ onset, vowel, coda }) => {
      const initial = String.fromCharCode(0x1100 + onsets.indexOf(onset));
      const final = coda ? String.fromCharCode(0x11a7 + codas.indexOf(coda)) : '';
      return initial + vowel + final;
    }).join('').normalize('NFC');
  });
}

// Groups use positional Unicode jamo, as produced by NFD.
const vowelMergers = ['ᅢᅦ', 'ᅤᅨ', 'ᅫᅬᅰ'];
const similarSounds = ['ᄀᄏᄁ', 'ᄃᄐᄄ', 'ᄇᄑᄈ', 'ᄌᄎᄍ', 'ᄉᄊ', 'ᅥᅩ', 'ᅳᅮ'];

function substitutionCost(left: string, right: string): number {
  if (left === right) return 0;
  if (vowelMergers.some((group) => group.includes(left) && group.includes(right))) return 0.15;
  return similarSounds.some((group) => group.includes(left) && group.includes(right)) ? 0.45 : 1;
}

function weightedJamoDistance(left: string, right: string): number {
  let previous = Float64Array.from({ length: right.length + 1 }, (_, index) => index);
  let current = new Float64Array(previous.length);
  for (let i = 1; i <= left.length; i++) {
    current[0] = i;
    for (let j = 1; j <= right.length; j++) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1,
        previous[j - 1] + substitutionCost(left[i - 1], right[j - 1]));
    }
    [previous, current] = [current, previous];
  }
  return previous[right.length];
}

export function compareKoreanPronunciation(heard: string, expected: string): { score: number; close: boolean } | null {
  const hangul = /^[가-힣]+(?: [가-힣]+)*$/u;
  if (!hangul.test(heard) || !hangul.test(expected)) return null;
  const pronunciation = (value: string) => normalizeKoreanPronunciation(value).replace(/ /gu, '').normalize('NFD');
  const left = pronunciation(heard);
  const right = pronunciation(expected);
  const length = Math.max(left.length, right.length);
  if (length > 300) return null;
  if (left === right) return { score: 1, close: true };
  // Avoid fuzzy promotion for dropped or added words, while tolerating identical sounds with different spacing.
  if (heard.split(' ').length !== expected.split(' ').length) return null;
  const score = 1 - weightedJamoDistance(left, right) / length;
  return { score, close: score >= (length <= 4 ? 0.65 : 0.72) };
}
