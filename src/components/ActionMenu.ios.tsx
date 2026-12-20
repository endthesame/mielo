import { Button, Host, Menu, RNHostView, Section, Toggle } from '@expo/ui/swift-ui';
import { accessibilityLabel, disabled } from '@expo/ui/swift-ui/modifiers';
import type { ActionMenuProps } from './ActionMenu';

export default function ActionMenu({ label, title, items, onSelect, style, children }: ActionMenuProps) {
  const actions = items.map((item) => {
    const modifiers = item.attributes?.disabled ? [disabled(true)] : undefined;
    if (item.state) return <Toggle key={item.id} label={item.title} isOn={item.state === 'on'} modifiers={modifiers}
      onIsOnChange={() => onSelect(item.id)} />;
    return <Button key={item.id} label={item.title} role={item.attributes?.destructive ? 'destructive' : undefined}
      modifiers={modifiers} onPress={() => onSelect(item.id)} />;
  });
  return <Host style={style} ignoreSafeArea="all">
    <Menu modifiers={[accessibilityLabel(label)]} label={<RNHostView matchContents boundedByHost><>{children}</></RNHostView>}>
      {title ? <Section title={title}>{actions}</Section> : actions}
    </Menu>
  </Host>;
}
