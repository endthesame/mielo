import { MenuView } from '@expo/ui/community/menu';
import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

export type ActionMenuItem = {
  id: string;
  title: string;
  state?: 'on' | 'off';
  attributes?: { disabled?: boolean; destructive?: boolean };
};

export type ActionMenuProps = {
  label: string;
  title?: string;
  items: ActionMenuItem[];
  onSelect: (id: string) => void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

export default function ActionMenu({ title, items, onSelect, style, children }: ActionMenuProps) {
  return <MenuView title={title} style={style} actions={items}
    onPressAction={({ nativeEvent }) => onSelect(nativeEvent.event)}>{children}</MenuView>;
}
