import { Icon, type IconifyIcon } from '@iconify/react';

export function Icono({ icon, size = 20 }: { icon: IconifyIcon; size?: number }) {
  return <Icon icon={icon} width={size} height={size} aria-hidden="true" focusable="false" />;
}
