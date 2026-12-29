import SettingsPage from '@/settings/SettingsPage';
import GeneralSettings from '@/settings/GeneralSettings';

export default function GeneralSettingsRoute() {
  return <SettingsPage content={GeneralSettings} />;
}
