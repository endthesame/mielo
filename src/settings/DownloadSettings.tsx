import { useState } from 'react';
import LanguageDownloads from './LanguageDownloads';
import { examplePacks, formPacks } from '../languages/study-packs';
import { useTranslation } from '../i18n/use-translation';
import TinyDownloads from './TinyDownloads';
import { tinyAvailable } from '../speech/tinyasr/engine';
import type { SettingsProps } from './SettingsPage';

export default function DownloadSettings({ onBusyChange }: SettingsProps) {
  const t = useTranslation();
  const [busy, setBusy] = useState(false);
  function changeBusy(value: boolean) {
    setBusy(value);
    onBusyChange(value);
  }

  return <>
    {tinyAvailable && <TinyDownloads disabled={busy} onBusyChange={changeBusy} />}
    {process.env.EXPO_OS === 'ios' && <>
      <LanguageDownloads packs={formPacks} removalHint={t('Exact matches will still work. You can download the pack again anytime.')} title={t('Word forms')}
        description={t('Find inflected words in examples and get feedback when you type a different form.')}
        disabled={busy} onBusyChange={changeBusy} />
      <LanguageDownloads packs={examplePacks} removalHint={t('Saved examples will stay in your decks.')} title={t('Example library')}
        description={t('Find example sentences with translations offline.')}
        disabled={busy} onBusyChange={changeBusy} />
    </>}
  </>;
}
