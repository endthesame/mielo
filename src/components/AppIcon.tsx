import { Host, Icon } from '@expo/ui';
import { colors } from '../theme';

export function AppIcon({ name, size = 20, color = colors.primaryDark }: {
  name: Parameters<typeof Icon>[0]['name']; size?: number; color?: string;
}) {
  return <Host matchContents pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Icon name={name} size={size} color={color} />
  </Host>;
}
