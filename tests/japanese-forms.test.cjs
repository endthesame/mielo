const assert = require('node:assert/strict');
const { test } = require('node:test');
const { locateJapanese, sameJapaneseLexemes } = require('../src/languages/japanese/match.ts');
const { createFormSession, supportsForms } = require('../src/languages/word-forms.ts');
const { analyzeBlank, canAnalyze, resolveBlank, suggestedBlank } = require('../src/cloze/blank.ts');
const { createGapMatcher } = require('../src/cloze/cloze-gap.ts');
const { checkClozeInput } = require('../src/cloze/cloze-answer.ts');

function tokens(...parts) {
  let offset = 0;
  return parts.map(([surface, pos, baseForm = surface, pos1 = null]) => {
    const start = offset;
    offset += surface.length;
    return { start, end: offset, surface, pos, pos1, baseForm, isUnknown: false };
  });
}
const eat = ['食べる', '動詞'];
const stem = ['食べ', '動詞', '食べる'];
const past = [['まし', '助動詞', 'ます'], ['た', '助動詞']];
const photo = [['写真', '名詞'], ['を', '助詞']];
function answer(term, sentence) {
  const text = sentence.map(t => t.surface).join('');
  const word = term.map(t => t.surface).join('');
  const result = locateJapanese(word, text, term, sentence);
  return result && text.slice(result.gap.start, result.gap.end);
}

test('IPADIC spans cover auxiliaries, preserve requests and respect UTF-16', () => {
  const prefix = [['🍙', '記号'], ['を', '助詞']];
  assert.equal(answer(tokens(eat), tokens(...prefix, stem, ...past)), '食べました');
  assert.equal(answer(tokens(eat), tokens(...prefix, stem, ['られ', '動詞', 'られる', '接尾'], ['ます', '助動詞'])), '食べられます');
  assert.equal(answer(tokens(eat), tokens(...prefix, stem, ['て', '助詞'], ['ください', '動詞', 'くださる'])), '食べて');
  assert.equal(answer(tokens(...photo, ['撮る', '動詞']),
    tokens(['今日', '名詞', '今日', '副詞可能'], ...photo, ['撮り', '動詞', '撮る'], ...past)), '写真を撮りました');
});

test('rejects derived nouns, compounds, repeated and disconnected phrases', () => {
  assert.equal(answer(tokens(['高い', '形容詞']), tokens(['山の', '名詞'], ['高', '形容詞', '高い'], ['さ', '名詞'])), null);
  assert.equal(answer(tokens(['東京', '名詞']), tokens(['東京', '名詞'], ['都', '名詞'], ['で', '助詞'])), null);
  assert.equal(answer(tokens(eat), tokens(eat, ['が', '助詞'], stem, ...past)), null);
  assert.equal(answer(tokens(...photo, ['撮る', '動詞']),
    tokens(...photo, ['たくさん', '名詞'], ['撮っ', '動詞', '撮る'], ['た', '助動詞'])), null);
});

test('Japanese typing distinguishes a different form from a correct answer', async () => {
  assert.ok(supportsForms('ja-JP') && supportsForms('jpn'));
  const session = createFormSession({ ja: async () => ({
    sameLexemes: (_, input) => sameJapaneseLexemes(tokens(stem, ...past), tokens([input, '動詞'])),
  }) });
  const question = { language: 'ja-JP', answer: '食べました', answerKey: createGapMatcher('ja').key('食べました') };
  for (const [input, result] of [['食べました', 'correct'], ['食べる', 'form'], ['飲む', 'different']]) {
    assert.equal((await checkClozeInput(question, input, session.sameLexemes)).result, result);
  }
  assert.equal(sameJapaneseLexemes(tokens(...photo, ['撮る', '動詞']), tokens(['撮る', '動詞'])), false);
  session.dispose();
});

test('missing dictionaries preserve exact matches, analysis respects manual and reading-only choices', async () => {
  const text = '毎日読むが昨日は読まなかった。';
  const matcher = createGapMatcher('ja');
  const example = { text, ...suggestedBlank('ja', '読む', text, '') };
  assert.ok(canAnalyze('ja', '読む', example));
  for (const gapMode of ['manual', 'reading']) assert.equal(canAnalyze('ja', '読む', { ...example, gapMode }), false);
  const offline = createFormSession({ ja: async () => null });
  assert.equal(await analyzeBlank(offline, 'ja', '読む', example), undefined);
  assert.deepEqual(resolveBlank(matcher, example, '読む'), { start: 2, end: 4 });
  const online = createFormSession({ ja: async () => ({ locate: async () => null }) });
  const blank = await analyzeBlank(online, 'ja', '読む', example);
  assert.equal(resolveBlank(matcher, { text, ...blank }, '読む'), null);
  offline.dispose();
  online.dispose();
});
