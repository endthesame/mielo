import { getLanguage, t } from '../i18n/messages';

export function formatMegabytes(bytes: number) {
  const size = (bytes / 1_000_000).toLocaleString(getLanguage(), { maximumFractionDigits: 1 });
  return t("{size} MB", { size });
}

export function downloadSizeLabel(bytes: number) {
  return t("Download size · {size}", { size: formatMegabytes(bytes) });
}

export function installedSizeLabel(bytes?: number | null) {
  return bytes ? t('Installed') + ' · ' + formatMegabytes(bytes) : t('Installed');
}
