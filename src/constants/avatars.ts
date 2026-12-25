export interface SystemAvatar {
  id: string;
  emoji: string;
  from: string;
  to: string;
  default?: boolean;
}

export const DEFAULT_AVATAR = 'preset:default';

export const SYSTEM_AVATARS: SystemAvatar[] = [
  { id: DEFAULT_AVATAR, emoji: '', from: '#e3e7ee', to: '#d8dee9', default: true },
  { id: 'preset:cat', emoji: '🐱', from: '#dbeafe', to: '#bfdbfe' },
  { id: 'preset:bear', emoji: '🐻', from: '#fde8d8', to: '#fcd9bd' },
  { id: 'preset:fox', emoji: '🦊', from: '#ffe4d6', to: '#fed7aa' },
  { id: 'preset:panda', emoji: '🐼', from: '#e5e7eb', to: '#d1d5db' },
  { id: 'preset:rabbit', emoji: '🐰', from: '#fce7f3', to: '#fbcfe8' },
  { id: 'preset:koala', emoji: '🐨', from: '#e0f2fe', to: '#bae6fd' },
  { id: 'preset:lion', emoji: '🦁', from: '#fef3c7', to: '#fde68a' },
  { id: 'preset:chick', emoji: '🐥', from: '#fef9c3', to: '#fef08a' },
  { id: 'preset:frog', emoji: '🐸', from: '#dcfce7', to: '#bbf7d0' },
  { id: 'preset:unicorn', emoji: '🦄', from: '#ede9fe', to: '#ddd6fe' },
  { id: 'preset:astronaut', emoji: '🧑‍🚀', from: '#dbeafe', to: '#c7d2fe' },
  { id: 'preset:flower', emoji: '🌸', from: '#ffe4e6', to: '#fecdd3' },
];

export function getAvatarPreset(avatar: string | null | undefined): SystemAvatar | null {
  if (!avatar) return SYSTEM_AVATARS[0] ?? null;
  return SYSTEM_AVATARS.find((item) => item.id === avatar) ?? null;
}

export function isImageAvatar(avatar: string | null | undefined): boolean {
  return Boolean(avatar && avatar.startsWith('data:image'));
}