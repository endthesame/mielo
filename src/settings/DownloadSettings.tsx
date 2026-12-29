import { useState } from 'react';
import KoreanDownloadSettings from '../korean-examples/download-settings';
import TinyDownloads from './TinyDownloads';
import { tinyAvailable } from '../speech/tinyasr/engine';
import type { SettingsProps } from './SettingsPage';

export default function DownloadSettings({ onBusyChange }: SettingsProps) {
  const [busy, setBusy] = useState(false);
  function changeBusy(value: boolean) {
    setBusy(value);
    onBusyChange(value);
  }

  return <>
    {tinyAvailable && <TinyDownloads disabled={busy} onBusyChange={changeBusy} />}
    {process.env.EXPO_OS === 'ios' && <KoreanDownloadSettings disabled={busy} onBusyChange={changeBusy} />}
  </>;
}
