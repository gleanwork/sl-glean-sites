// ─── Avatar ──────────────────────────────────────────────────────────────────
// Renders a colored circle with initials, like Slack/Teams avatars.

import { cn } from '@/lib/utils/cn';

interface Props {
  initials: string;
  color?: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZES = {
  sm: 'w-6 h-6 text-[10px]',
  md: 'w-8 h-8 text-xs',
  lg: 'w-10 h-10 text-sm',
};

export default function Avatar({ initials, color = '#343CED', size = 'md' }: Props) {
  return (
    <div
      className={cn(SIZES[size], 'rounded-full flex items-center justify-center text-white font-medium shrink-0')}
      style={{ backgroundColor: color }}
    >
      {initials}
    </div>
  );
}
