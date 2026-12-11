import type { ComponentProps } from 'react';
import { StyleSheet } from 'react-native';
import Button from '../components/Button';
import { spacing } from '../theme';

type Props = Omit<ComponentProps<typeof Button>, 'align' | 'style' | 'variant'> & {
  variant?: 'text' | 'destructive';
};

export default function SettingsAction({ variant = 'text', ...props }: Props) {
  return <Button {...props} variant={variant} align="start" style={styles.action} />;
}

const styles = StyleSheet.create({
  action: { alignSelf: 'flex-start', minWidth: 48, maxWidth: '100%', paddingHorizontal: 0, paddingVertical: spacing.xs },
});
