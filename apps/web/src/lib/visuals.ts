import mascotUrl from '../assets/visuals/brand/mascot.jpg';
import dishMeatUrl from '../assets/visuals/dishes/meat.jpg';
import dishVegUrl from '../assets/visuals/dishes/veg.jpg';
import dishSoupUrl from '../assets/visuals/dishes/soup.jpg';
import dishStapleUrl from '../assets/visuals/dishes/staple.jpg';
import dishDessertUrl from '../assets/visuals/dishes/dessert.jpg';
import emptyTasksUrl from '../assets/visuals/empty/tasks.jpg';
import emptyKitchenUrl from '../assets/visuals/empty/kitchen.jpg';
import emptyBasketUrl from '../assets/visuals/empty/basket.jpg';
import emptyTravelUrl from '../assets/visuals/empty/travel.jpg';
import emptyLedgerUrl from '../assets/visuals/empty/ledger.jpg';
import emptyHomeUrl from '../assets/visuals/empty/home.jpg';
import loginHomeUrl from '../assets/visuals/scenes/login-home.jpg';
import guestInviteUrl from '../assets/visuals/scenes/guest-invite.jpg';
import avatarDadUrl from '../assets/visuals/avatars/dad.jpg';
import avatarMomUrl from '../assets/visuals/avatars/mom.jpg';
import avatarGrandpaUrl from '../assets/visuals/avatars/grandpa.jpg';
import avatarGrandmaUrl from '../assets/visuals/avatars/grandma.jpg';
import avatarBoyUrl from '../assets/visuals/avatars/boy.jpg';
import avatarGirlUrl from '../assets/visuals/avatars/girl.jpg';
import avatarCatUrl from '../assets/visuals/avatars/cat.jpg';
import avatarDogUrl from '../assets/visuals/avatars/dog.jpg';

export const BRAND_MASCOT_URL = mascotUrl;
export const LOGIN_SCENE_URL = loginHomeUrl;
export const GUEST_INVITE_BANNER_URL = guestInviteUrl;

/** 菜品五大分类的暖纸水粉兜底图（无实拍照片时使用）。 */
export const DISH_CATEGORY_ART: Record<string, string> = {
  荤菜: dishMeatUrl,
  素菜: dishVegUrl,
  汤: dishSoupUrl,
  主食: dishStapleUrl,
  甜品: dishDessertUrl,
};

export function dishArtFor(category: string | undefined): string | undefined {
  return category ? DISH_CATEGORY_ART[category] : undefined;
}

export type EmptyScene = 'tasks' | 'kitchen' | 'basket' | 'travel' | 'ledger' | 'home';

export const EMPTY_SCENE_ART: Record<EmptyScene, string> = {
  tasks: emptyTasksUrl,
  kitchen: emptyKitchenUrl,
  basket: emptyBasketUrl,
  travel: emptyTravelUrl,
  ledger: emptyLedgerUrl,
  home: emptyHomeUrl,
};

const EMOJI_TO_SCENE: Record<string, EmptyScene> = {
  '✅': 'tasks',
  '🗓': 'tasks',
  '🗓️': 'tasks',
  '📋': 'tasks',
  '⏰': 'tasks',
  '🔔': 'tasks',
  '💬': 'tasks',
  '📮': 'tasks',
  '📭': 'tasks',
  '🗒️': 'tasks',
  '🍳': 'kitchen',
  '🍲': 'kitchen',
  '🍽️': 'kitchen',
  '🍽': 'kitchen',
  '🥘': 'kitchen',
  '🧺': 'basket',
  '📦': 'basket',
  '🛒': 'basket',
  '🗄️': 'basket',
  '🔧': 'basket',
  '🔌': 'basket',
  '🔎': 'basket',
  '🔍': 'basket',
  '🧳': 'travel',
  '🎬': 'travel',
  '📷': 'travel',
  '📸': 'travel',
  '🖼️': 'travel',
  '🎞️': 'travel',
  '✈️': 'travel',
  '🗺️': 'travel',
  '🧹': 'travel',
  '🧾': 'ledger',
  '📜': 'ledger',
  '🎁': 'ledger',
  '⭐': 'ledger',
  '💰': 'ledger',
  '📊': 'ledger',
  '🕘': 'ledger',
  '🏡': 'home',
  '👋': 'home',
  '📶': 'home',
  '👤': 'home',
  '👥': 'home',
  '🔐': 'home',
  '💾': 'home',
  '🔗': 'home',
  '📚': 'home',
  '💡': 'home',
};

/** 按现有 EmptyState 的语义 emoji 自动映射到六组统一画风的轻绘本空态。 */
export function emptySceneForEmoji(emoji?: string): EmptyScene {
  if (!emoji) return 'home';
  return EMOJI_TO_SCENE[emoji.trim()] ?? 'home';
}

export interface AvatarPreset {
  /** 存入 member.avatarEmoji 字段的短键（≤ 16 字符，兼容现有契约无需改后端） */
  token: string;
  label: string;
  /** 纯文本下拉框 / Canvas 海报等无法画图时的友好 emoji 兜底 */
  fallbackEmoji: string;
  src: string;
}

export const AVATAR_PRESETS: readonly AvatarPreset[] = [
  { token: 'av:dad', label: '爸爸', fallbackEmoji: '👨', src: avatarDadUrl },
  { token: 'av:mom', label: '妈妈', fallbackEmoji: '👩', src: avatarMomUrl },
  { token: 'av:grandpa', label: '爷爷', fallbackEmoji: '👴', src: avatarGrandpaUrl },
  { token: 'av:grandma', label: '奶奶', fallbackEmoji: '👵', src: avatarGrandmaUrl },
  { token: 'av:boy', label: '男孩', fallbackEmoji: '👦', src: avatarBoyUrl },
  { token: 'av:girl', label: '女孩', fallbackEmoji: '👧', src: avatarGirlUrl },
  { token: 'av:cat', label: '橘猫', fallbackEmoji: '🐱', src: avatarCatUrl },
  { token: 'av:dog', label: '柴犬', fallbackEmoji: '🐶', src: avatarDogUrl },
] as const;

const PRESET_MAP = new Map<string, AvatarPreset>(AVATAR_PRESETS.map((one) => [one.token, one]));

export function avatarPresetFor(value: string | null | undefined): AvatarPreset | undefined {
  if (!value) return undefined;
  return PRESET_MAP.get(value.trim());
}

/** 用于 `<option>`、Canvas 文本等纯文字场景：把 `av:*` 键转成自然 emoji，绝不露出内部前缀。 */
export function avatarText(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return '';
  const preset = PRESET_MAP.get(trimmed);
  return preset ? preset.fallbackEmoji : trimmed;
}
