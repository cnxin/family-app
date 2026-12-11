import { CATEGORY_EMOJI } from '../lib/cart';
import {
  AVATAR_PRESETS,
  BRAND_MASCOT_URL,
  avatarPresetFor,
  dishArtFor,
} from '../lib/visuals';

const BRAND_SIZES = {
  xs: 'size-[26px] rounded-[8px]',
  sm: 'size-7 rounded-[9px]',
  md: 'size-11 rounded-2xl',
  lg: 'size-14 rounded-2xl',
} as const;

/** 小管家品牌徽章（磨砂陶瓷 3D 微缩小屋，小尺寸辨识度高，浅/深色自适应）。 */
export function BrandMark({
  size = 'sm',
  className = '',
}: {
  size?: keyof typeof BRAND_SIZES;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={
        'inline-flex shrink-0 overflow-hidden border border-border/80 bg-[#FAF5EB] ' +
        'shadow-[0_2px_8px_-2px_oklch(0.25_0.03_60/0.18)] ' +
        `${BRAND_SIZES[size]} ${className}`
      }
    >
      <img
        src={BRAND_MASCOT_URL}
        alt=""
        className="visual-art size-full object-cover"
      />
    </span>
  );
}

/** 菜品封面图：有实拍照片用照片，无照片时用统一暖纸水粉菜类插画，再兜底 emoji。 */
export function DishVisual({
  photoUrl,
  category,
  alt = '',
  hoverZoom = false,
  className = '',
}: {
  photoUrl?: string | null;
  category?: string;
  alt?: string;
  hoverZoom?: boolean;
  className?: string;
}) {
  const art = photoUrl || dishArtFor(category);
  const zoomClass = hoverZoom
    ? 'transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:scale-[1.04]'
    : '';
  if (art) {
    return (
      <img
        src={art}
        alt={alt}
        loading="lazy"
        className={`size-full object-cover ${photoUrl ? '' : 'visual-art'} ${zoomClass} ${className}`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`select-none text-2xl ${hoverZoom ? 'transition-transform duration-200 ease-out group-hover:scale-105' : ''} ${className}`}
    >
      {(category && CATEGORY_EMOJI[category]) || '🍽️'}
    </span>
  );
}

const AVATAR_SIZES = {
  xs: 'size-5 text-[12px]',
  sm: 'size-7 text-[15px]',
  md: 'size-8 text-base',
  lg: 'size-11 text-2xl',
  xl: 'size-14 text-3xl',
} as const;

/** 成员头像：支持 `av:*` 绘本头像包，同时向下兼容任意用户自填 emoji 或文字。 */
export function MemberAvatar({
  avatar,
  fallback = '我',
  size = 'md',
  rounded = 'full',
  className = '',
}: {
  avatar?: string | null;
  fallback?: string;
  size?: keyof typeof AVATAR_SIZES;
  rounded?: 'full' | 'xl' | '2xl';
  className?: string;
}) {
  const preset = avatarPresetFor(avatar);
  const shape = rounded === 'full' ? 'rounded-full' : rounded === '2xl' ? 'rounded-2xl' : 'rounded-xl';
  if (preset) {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex shrink-0 overflow-hidden bg-muted ring-1 ring-inset ring-border/75 ${shape} ${AVATAR_SIZES[size]} ${className}`}
      >
        <img
          src={preset.src}
          alt=""
          loading="lazy"
          className="visual-art size-full object-cover"
        />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center bg-muted ring-1 ring-inset ring-border/70 ${shape} ${AVATAR_SIZES[size]} ${className}`}
    >
      {avatar?.trim() || fallback}
    </span>
  );
}

/** 成员编辑/邀请弹窗用的家庭绘本头像选择器（点击即填预设键，亦兼容下方自定义 emoji）。 */
export function AvatarPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const active = value.trim();
  return (
    <div className="grid grid-cols-4 gap-2" role="group" aria-label="家庭绘本头像">
      {AVATAR_PRESETS.map((preset) => {
        const selected = active === preset.token;
        return (
          <button
            key={preset.token}
            type="button"
            aria-pressed={selected}
            aria-label={`选择${preset.label}头像`}
            onClick={() => {
              navigator.vibrate?.(8);
              onChange(preset.token);
            }}
            className={
              'flex flex-col items-center gap-1 rounded-xl border p-2 transition-[border-color,background-color,transform] ' +
              'duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-95 focus-visible:outline-none ' +
              'focus-visible:ring-2 focus-visible:ring-accent/60 ' +
              (selected
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border/80 bg-surface text-ink-soft hover:border-accent/45 hover:bg-muted/50')
            }
          >
            <span className="size-11 overflow-hidden rounded-full ring-1 ring-border/70">
              <img src={preset.src} alt="" className="visual-art size-full object-cover" />
            </span>
            <span className="text-[11.5px] font-medium leading-tight">{preset.label}</span>
          </button>
        );
      })}
    </div>
  );
}
