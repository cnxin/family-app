import type { ReactNode } from 'react';

export type NavIconName =
  | 'today'
  | 'eat'
  | 'schedule'
  | 'home'
  | 'order'
  | 'kitchen'
  | 'shopping'
  | 'calendar'
  | 'tasks'
  | 'notifications'
  | 'recipes'
  | 'reminders'
  | 'polls'
  | 'inventory'
  | 'assets'
  | 'locations'
  | 'finance'
  | 'points'
  | 'guests'
  | 'smart-home'
  | 'external-access'
  | 'media'
  | 'travel'
  | 'memories'
  | 'knowledge'
  | 'activity'
  | 'assistant'
  | 'members'
  | 'backups'
  | 'profile'
  | 'settings'
  | 'search'
  | 'sun'
  | 'moon'
  | 'action'
  | 'dish'
  | 'item'
  | 'brand';

/**
 * 按生活领域分配柔和底色色板（见 index.css 的 .tint-*）：
 * 避免「家里」17 张磁贴全是同一块绿底汉字，远看分不出饮食、家务、财务与生活。
 */
export function domainTint(key: string): string {
  switch (key) {
    case 'order':
    case 'kitchen':
    case 'recipes':
    case 'shopping':
      return 'tint-warm';
    case 'today':
    case 'calendar':
    case 'tasks':
    case 'reminders':
    case 'polls':
      return 'tint-pine';
    case 'inventory':
    case 'assets':
    case 'locations':
    case 'finance':
    case 'smart-home':
    case 'external-access':
    case 'backups':
      return 'tint-amber';
    case 'media':
    case 'travel':
    case 'knowledge':
      return 'tint-sky';
    case 'points':
    case 'guests':
    case 'memories':
    case 'activity':
      return 'tint-plum';
    case 'assistant':
      return 'tint-jade';
    default:
      return 'tint-pine';
  }
}

const PATHS: Record<string, ReactNode> = {
  brand: (
    <>
      <path d="M3.5 10.2 12 3.4l8.5 6.8" />
      <path d="M6 8.8V19a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 18 19V8.8" />
      <path d="M12 11.2l.85 2.05 2.05.85-2.05.85L12 17l-.85-2.05-2.05-.85 2.05-.85Z" fill="currentColor" stroke="none" />
    </>
  ),
  today: (
    <>
      <path d="M3.5 10.5 12 3.75l8.5 6.75" />
      <path d="M6 9.2V19a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 18 19V9.2" />
      <path d="M9.75 20.5v-5.25a1.25 1.25 0 0 1 1.25-1.25h2a1.25 1.25 0 0 1 1.25 1.25v5.25" />
    </>
  ),
  eat: (
    <>
      <path d="M4 12h16a8 8 0 0 1-16 0Z" />
      <path d="M9 19.5h6" />
      <path d="M8.5 5.5c0 1.3 1.2 1.7 1.2 3M12.5 4.5c0 1.5 1.2 2 1.2 3.5M16.2 6c0 1.2 1 1.5 1 2.6" />
    </>
  ),
  order: (
    <>
      <path d="M4 15.5a8 8 0 0 1 16 0Z" />
      <path d="M12 5v2.5" />
      <path d="M2.75 18.5h18.5" />
    </>
  ),
  kitchen: (
    <>
      <rect x="4.5" y="8" width="15" height="10.5" rx="2.5" />
      <path d="M2.5 10.5h2M19.5 10.5h2M9.5 5.5h5" />
      <path d="M9.5 12.5v3M14.5 12.5v3" />
    </>
  ),
  shopping: (
    <>
      <path d="M5.2 9.5h13.6l-1.35 9.2a2 2 0 0 1-1.98 1.7H8.53a2 2 0 0 1-1.98-1.7Z" />
      <path d="M8.5 9.5V7.2a3.5 3.5 0 0 1 7 0v2.3" />
      <path d="M9.75 13.5v3M14.25 13.5v3" />
    </>
  ),
  schedule: (
    <>
      <rect x="3.75" y="5.25" width="16.5" height="15" rx="2.5" />
      <path d="M8 3.5v3.5M16 3.5v3.5M3.75 9.75h16.5" />
      <circle cx="8.75" cy="14" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="14" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="15.25" cy="14" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.75" y="5.25" width="16.5" height="15" rx="2.5" />
      <path d="M8 3.5v3.5M16 3.5v3.5M3.75 9.75h16.5" />
      <path d="M8.5 13.5h3v3h-3z" />
    </>
  ),
  tasks: (
    <>
      <circle cx="12" cy="12" r="8.25" />
      <path d="m8.6 12.2 2.3 2.3 4.6-4.8" />
    </>
  ),
  notifications: (
    <>
      <path d="M6.5 9.75a5.5 5.5 0 0 1 11 0c0 4.2 1.75 5.75 1.75 5.75H4.75S6.5 13.95 6.5 9.75Z" />
      <path d="M10 18.5a2.25 2.25 0 0 0 4 0" />
    </>
  ),
  home: (
    <>
      <rect x="3.75" y="3.75" width="7" height="7" rx="2" />
      <rect x="13.25" y="3.75" width="7" height="7" rx="2" />
      <rect x="3.75" y="13.25" width="7" height="7" rx="2" />
      <rect x="13.25" y="13.25" width="7" height="7" rx="2" />
    </>
  ),
  recipes: (
    <>
      <path d="M5.25 4h11.25A2.25 2.25 0 0 1 18.75 6.25v13.5H7.5A2.25 2.25 0 0 1 5.25 17.5V4.5a.5.5 0 0 1 .5-.5Z" />
      <path d="M5.25 17.5A2.25 2.25 0 0 1 7.5 15.25h11.25" />
      <path d="M9.25 8.5h5.5M9.25 11.5h3.75" />
    </>
  ),
  reminders: (
    <>
      <circle cx="12" cy="12.5" r="7" />
      <path d="M12 9v3.7l2.3 1.5M5.2 4.5 3 6.7M18.8 4.5 21 6.7" />
    </>
  ),
  polls: (
    <>
      <rect x="4" y="11.25" width="3.75" height="7.5" rx="1" />
      <rect x="10.12" y="5.25" width="3.75" height="13.5" rx="1" />
      <rect x="16.25" y="8.5" width="3.75" height="10.25" rx="1" />
    </>
  ),
  inventory: (
    <>
      <path d="m12 3.5 8 4.4v8.2l-8 4.4-8-4.4V7.9Z" />
      <path d="m4 7.9 8 4.4 8-4.4M12 12.3v8.2M8 5.7l8 4.4" />
    </>
  ),
  assets: (
    <>
      <rect x="5" y="3.75" width="14" height="16.5" rx="2.25" />
      <path d="M5 10.5h14M8.5 7.25v1M8.5 13.75v2.25" />
    </>
  ),
  locations: (
    <>
      <rect x="3.75" y="4.25" width="16.5" height="15.5" rx="2.25" />
      <path d="M11.5 4.25v9.5M3.75 13.75h16.5M15.75 13.75v6" />
    </>
  ),
  finance: (
    <>
      <rect x="3.5" y="5.75" width="17" height="12.5" rx="2.5" />
      <path d="M16 10.25h4.5v3.5H16a1.75 1.75 0 0 1 0-3.5ZM3.5 9h8" />
    </>
  ),
  points: (
    <path d="m12 4.2 2.45 5.1 5.6.78-4.08 3.92.98 5.58L12 16.92l-4.95 2.66.98-5.58L3.95 10.08l5.6-.78Z" />
  ),
  guests: (
    <>
      <circle cx="9.25" cy="8.5" r="3" />
      <path d="M3.75 18.75a5.5 5.5 0 0 1 11 0" />
      <circle cx="16.25" cy="9.25" r="2.25" />
      <path d="M16.5 14a4.5 4.5 0 0 1 3.75 4.5" />
    </>
  ),
  'smart-home': (
    <>
      <path d="M9.5 18h5M10.25 20.5h3.5" />
      <path d="M8.5 14.8A5.75 5.75 0 1 1 15.5 14.8c-.65.52-1 1.25-1 2.05v.15h-5v-.15c0-.8-.35-1.53-1-2.05Z" />
    </>
  ),
  'external-access': (
    <>
      <circle cx="12" cy="12" r="8.25" />
      <path d="M3.75 12h16.5M12 3.75a12.5 12.5 0 0 1 3.25 8.25A12.5 12.5 0 0 1 12 20.25a12.5 12.5 0 0 1-3.25-8.25A12.5 12.5 0 0 1 12 3.75Z" />
    </>
  ),
  media: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
      <path d="m10.4 9.35 4.8 2.65-4.8 2.65Z" fill="currentColor" stroke="none" />
    </>
  ),
  travel: (
    <>
      <rect x="5.5" y="7.75" width="13" height="12.5" rx="2.25" />
      <path d="M9.25 7.75V5.5A1.5 1.5 0 0 1 10.75 4h2.5a1.5 1.5 0 0 1 1.5 1.5v2.25M9.5 11.75v4.5M14.5 11.75v4.5" />
    </>
  ),
  memories: (
    <>
      <rect x="3.75" y="4.75" width="16.5" height="14.5" rx="2.5" />
      <circle cx="8.75" cy="9.5" r="1.5" />
      <path d="m4.5 17 4.75-4.25 3.5 3 3-2.5L20 17" />
    </>
  ),
  knowledge: (
    <>
      <path d="M4.25 5A2.25 2.25 0 0 1 6.5 2.75H12v16.5H6.5A2.25 2.25 0 0 0 4.25 21.5ZM19.75 5a2.25 2.25 0 0 0-2.25-2.25H12v16.5h5.5a2.25 2.25 0 0 1 2.25 2.25Z" />
    </>
  ),
  activity: (
    <path d="M3.5 12h3.6l2.4-5 4.2 10 2.6-5h4.2" />
  ),
  assistant: (
    <>
      <path d="m11 5 1.7 4.8 4.8 1.7-4.8 1.7L11 18l-1.7-4.8-4.8-1.7 4.8-1.7Z" />
      <path d="m18 4.2.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7Z" />
    </>
  ),
  members: (
    <>
      <circle cx="12" cy="8.25" r="3.25" />
      <path d="M5.5 19.25a6.5 6.5 0 0 1 13 0" />
    </>
  ),
  backups: (
    <>
      <path d="M6.75 18.25h10.5a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7.1 8.6a4.25 4.25 0 0 0-.35 9.65Z" />
      <path d="M12 11v5M9.75 13.75 12 16l2.25-2.25" />
    </>
  ),
  profile: (
    <>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5.25 19.5a6.75 6.75 0 0 1 13.5 0" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7.5h16M4 16.5h16" />
      <circle cx="9" cy="7.5" r="2.25" fill="var(--color-surface)" />
      <circle cx="15" cy="16.5" r="2.25" fill="var(--color-surface)" />
    </>
  ),
  search: (
    <>
      <circle cx="10.75" cy="10.75" r="6.5" />
      <path d="m15.6 15.6 4.15 4.15" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.64 5.64l1.55 1.55M16.81 16.81l1.55 1.55M18.36 5.64l-1.55 1.55M7.19 16.81l-1.55 1.55" />
    </>
  ),
  moon: (
    <path d="M19.5 14.3A7.75 7.75 0 0 1 9.7 4.5a7.75 7.75 0 1 0 9.8 9.8Z" />
  ),
  action: (
    <path d="M13.2 3.5 5.75 13h5.5l-.95 7.5L18.25 11h-5.5Z" />
  ),
  dish: (
    <>
      <path d="M4 12.5h16a8 8 0 0 1-16 0Z" />
      <path d="M9 19.5h6" />
    </>
  ),
  item: (
    <>
      <path d="M12 20.25s6-5.25 6-10a6 6 0 1 0-12 0c0 4.75 6 10 6 10Z" />
      <circle cx="12" cy="10.25" r="2" />
    </>
  ),
};

export function NavIcon({
  name,
  size = 18,
  className = '',
  strokeWidth = 1.75,
}: {
  name: string;
  size?: number;
  className?: string;
  strokeWidth?: number;
}) {
  const path = PATHS[name] ?? PATHS.home;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`block shrink-0 ${className}`}
    >
      {path}
    </svg>
  );
}
