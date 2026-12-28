const test = require('node:test');
const assert = require('node:assert/strict');
const { deviceLanguage, parsePreference, getLanguage, updateLanguage, t, subscribeLanguage, interfaceLanguages } = require('../src/i18n/messages.ts');
const { languageName } = require('../src/languages/languages.ts');

test('device preferences use the first supported language, including regional variants', () => {
  assert.equal(deviceLanguage(['ja-JP', 'ko-KR', 'ru-RU', 'en-US']), 'ko');
  assert.equal(deviceLanguage(['ja-JP', 'ru-RU', 'en-US']), 'ru');
  assert.equal(deviceLanguage(['en-GB', 'ru']), 'en');
  assert.equal(deviceLanguage(['ja', 'fr']), 'en');
  assert.equal(deviceLanguage([]), 'en');
  assert.equal(parsePreference('unsupported'), 'system');
  assert.equal(parsePreference(null), 'system');
});

test('manual selection overrides device changes until system mode is restored', () => {
  let changes = 0;
  const unsubscribe = subscribeLanguage(() => changes++);
  try {
    updateLanguage('system', 'ru');
    assert.equal(t('Settings'), 'Настройки');
    updateLanguage(parsePreference('ko'));
    assert.equal(t('Settings'), '설정');
    updateLanguage('ko', 'en');
    updateLanguage('ko', 'ru');
    assert.equal(getLanguage(), 'ko');
    assert.equal(t('{count} of {total} words recognized', { count: 2, total: 3 }), '단어 3개 중 2개 인식');
    updateLanguage('system');
    assert.equal(t('Examples found: {length}', { length: 3 }), 'Найдено примеров: 3');
    assert.equal(languageName('ko'), 'корейский');
    assert.equal(languageName('ko', 'en'), 'Korean');
    assert.ok(changes > 0);
  } finally {
    unsubscribe();
    updateLanguage('system', 'en');
  }
});

test('Korean language picker labels include writing system variants', () => {
  assert.equal(languageName('en', 'ko'), '영어');
  assert.equal(languageName('ko', 'ko'), '한국어');
  assert.equal(languageName('zh-Hans', 'ko'), '중국어(간체)');
  assert.equal(languageName('zh-Hant', 'ko'), '중국어(번체)');
});

test('all translations preserve the interpolation fields of their English messages', () => {
  const fields = (text) => Array.from(text.matchAll(/\{(\w+)\}/g), ([, name]) => name).sort();
  for (const { messages } of Object.values(interfaceLanguages)) {
    if (!messages) continue;
    assert.deepEqual(Object.keys(messages).sort(), Object.keys(interfaceLanguages.ru.messages).sort());
    for (const [source, translated] of Object.entries(messages)) {
      assert.ok(translated.trim(), source);
      assert.deepEqual(fields(source), fields(translated), source);
    }
  }
});
