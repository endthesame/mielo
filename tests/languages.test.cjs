const test = require('node:test');
const assert = require('node:assert/strict');
const { languages, languageName, normalizeLanguageCode } = require('../src/languages/languages.ts');
const { whisperTinyMultilingual } = require('../src/speech/whisper-models.ts');
const { appleLanguage } = require('../src/translation/apple-language.ts');
const { resolveTranslationLanguage } = require('../src/languages/translation-preference.ts');
const { wordTranslationResult } = require('../src/translation/word-translation.ts');

test('языки приложения не ограничиваются моделью и сохраняют стабильные коды', () => {
  assert.ok(languages.some(({ code }) => code === 'ko'));
  assert.ok(languages.some(({ code }) => code === 'ja'));
  assert.ok(languages.some(({ code }) => code === 'eo'));
  assert.equal(languageName('ko', 'ru'), 'корейский');
  assert.equal(languageName('sco'), 'sco');
  assert.equal(normalizeLanguageCode(' SCO '), 'sco');
  assert.equal(normalizeLanguageCode('no!'), null);
  assert.equal(normalizeLanguageCode('abcd'), null);
});

test('мультиязычная модель Whisper публикует поддерживаемые коды', () => {
  const supported = whisperTinyMultilingual.supportedLanguages;
  for (const language of ['ko', 'en', 'jv']) assert.ok(supported.includes(language));
  for (const language of ['eo', 'yue']) assert.ok(!supported.includes(language));
});

test('Apple Translation accepts stored language aliases and preserves script and region', () => {
  assert.equal(appleLanguage(' KOR '), 'ko');
  assert.equal(appleLanguage('rus'), 'ru');
  assert.equal(appleLanguage('eng_GB'), 'en-GB');
  assert.equal(appleLanguage('zh_Hant_TW'), 'zh-Hant-TW');
  assert.throws(() => appleLanguage('no!'), RangeError);
});

test('translation defaults use the device language and preserve Chinese script or region', () => {
  assert.equal(resolveTranslationLanguage('system', 'en-US'), 'en');
  assert.equal(resolveTranslationLanguage('system', 'zh-Hant-HK'), 'zh-Hant');
  assert.equal(resolveTranslationLanguage('system', 'zh-TW'), 'zh-TW');
  assert.equal(resolveTranslationLanguage('fr', 'ru-RU'), 'fr');
  assert.equal(resolveTranslationLanguage('system', undefined), null);
});

test('a late translation response cannot fill a cancelled or replaced word request', () => {
  const job = { id: '2', source: 'ko', target: 'ru', items: [{ id: 'word', text: '학교' }] };
  const event = { kind: 'item', jobId: '2', itemId: 'word', text: ' школа ' };
  assert.equal(wordTranslationResult(job, event), 'школа');
  assert.equal(wordTranslationResult(undefined, event), undefined);
  assert.equal(wordTranslationResult(job, { ...event, jobId: '1' }), undefined);
  assert.equal(wordTranslationResult(job, { ...event, itemId: 'removed' }), undefined);
  assert.equal(wordTranslationResult(job, { ...event, text: ' ' }), undefined);
});
