const test = require('node:test');
const assert = require('node:assert/strict');
const { languages, languageName, normalizeLanguageCode } = require('../src/languages/languages.ts');
const { whisperTinyMultilingual } = require('../src/speech/whisper-models.ts');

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
