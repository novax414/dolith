import { Menu, Platform } from 'obsidian';
import { NamedButton } from './NamedButton';
import { Icon } from './Icon';
import { showMenu } from './showMenu';

export function OptionMenu<T extends string>({ name, value, options, change, disabled, tone }: {
 name: string; value: T; options: readonly { value: T; label: string }[];
 change: (value: T) => void; disabled?: boolean; tone?: string;
}) {
 const label = options.find(option => option.value === value)?.label;
 return <NamedButton type="button" className="todo-property-action todo-option-menu" label={name + ': ' + label}
  aria-haspopup="menu" disabled={disabled} data-tone={tone} onClick={event => {
   const menu = new Menu();
   if (!Platform.isMobile) menu.setUseNativeMenu(false);
   menu.addItem(item => item.setTitle(name).setIsLabel(true));
   for (const option of options) menu.addItem(item => item.setTitle(option.label).setChecked(value === option.value).onClick(() => change(option.value)));
   showMenu(menu, event.nativeEvent);
  }}>
  {tone && <span className="todo-status-dot" aria-hidden="true"/>}
  <span>{label}</span><span className="todo-option-chevron"><Icon name="back" size={14}/></span>
 </NamedButton>;
}
