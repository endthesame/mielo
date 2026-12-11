const test = require('node:test');
const assert = require('node:assert/strict');
const { deviceLanguage, parsePreference, getLanguage, updateLanguage, t, subscribeLanguage, interfaceLanguages } = require('../src/i18n/messages.ts');
const { languageName } = require('../src/languages/languages.ts');

test('device preferences use the first supported language, including regional variants', () => {
  assert.equal(deviceLanguage(['ko-KR', 'ru-RU', 'en-US']), 'ru');
  assert.equal(deviceLanguage(['en-GB', 'ru']), 'en');
  assert.equal(deviceLanguage(['ko', 'ja']), 'en');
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
    updateLanguage(parsePreference('en'));
    assert.equal(t('Settings'), 'Settings');
    updateLanguage('en', 'en');
    updateLanguage('en', 'ru');
    assert.equal(getLanguage(), 'en');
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

test('all translations preserve the interpolation fields of their English messages', () => {
  const fields = (text) => Array.from(text.matchAll(/\{(\w+)\}/g), ([, name]) => name).sort();
  for (const { messages } of Object.values(interfaceLanguages)) {
    for (const [source, translated] of Object.entries(messages ?? {})) {
      assert.ok(translated.trim(), source);
      assert.deepEqual(fields(source), fields(translated), source);
    }
  }
});
