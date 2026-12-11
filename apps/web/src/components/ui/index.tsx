import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { EMPTY_SCENE_ART, emptySceneForEmoji, type EmptyScene } from '../../lib/visuals';

/* 控件的四个状态（悬停/按下/聚焦/禁用）在这一层一次写清楚，页面不再各写各的。
   形状和 shadcn 对齐，等接入真正的 shadcn 组件时可以平替。 */

const base =
  'inline-flex items-center justify-center gap-2 rounded-[10px] text-sm font-medium ' +
  'transition-[background-color,border-color,color,box-shadow,transform,filter] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 ' +
  'focus-visible:ring-offset-bg disabled:pointer-events-none disabled:opacity-50 active:scale-[.97]';

const variants = {
  primary:
    'bg-accent text-on-accent shadow-[0_1px_2px_oklch(0.2_0.04_158/0.2),inset_0_1px_0_oklch(1_0_0/0.14)] ' +
    'hover:brightness-108 active:brightness-95',
  ghost: 'text-ink-soft hover:bg-muted/80 hover:text-ink',
  outline:
    'border border-border/85 bg-surface text-ink shadow-[0_1px_2px_oklch(0.25_0.02_60/0.03)] ' +
    'hover:border-border hover:bg-muted/65',
} as const;

export function buttonClass(variant: keyof typeof variants = 'primary', className = '') {
  return `${base} ${variants[variant]} h-10 px-4 ${className}`;
}

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants }) {
  return <button className={buttonClass(variant, className)} {...props} />;
}

export function Input({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={
        'h-10 w-full rounded-[10px] border border-border/85 bg-surface px-3.5 text-sm text-ink ' +
        'placeholder:text-ink-soft/65 shadow-[inset_0_1px_2px_oklch(0.25_0.02_60/0.025)] ' +
        'transition-[border-color,box-shadow] duration-150 ' +
        'hover:border-ink-soft/40 focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-accent/20 ' +
        `disabled:opacity-50 ${className}`
      }
      {...props}
    />
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`surface-card rounded-card border border-border/80 bg-surface ${className}`}>{children}</div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2.5 flex items-baseline justify-between px-1">
      <h2 className="text-[13px] font-semibold tracking-[0.02em] text-ink-soft">{children}</h2>
      {right}
    </div>
  );
}

export function Checkbox({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        navigator.vibrate?.(8);
        onChange();
      }}
      className={
        'grid size-[22px] shrink-0 place-items-center rounded-full border transition-[background-color,border-color,transform,box-shadow] ' +
        'duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ' +
        'disabled:opacity-40 ' +
        (checked
          ? 'border-accent bg-accent text-on-accent shadow-[0_1px_3px_oklch(0.3_0.07_158/0.25)]'
          : 'border-border bg-surface hover:border-accent/60')
      }
    >
      <svg
        viewBox="0 0 24 24"
        className={`size-3 transition-[transform,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${
          checked ? 'scale-100 opacity-100' : 'scale-75 opacity-0'
        }`}
      >
        <path
          d="M4 12.5l5.2 5.2L20 6.8"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

export const selectClass =
  'h-9 rounded-[10px] border border-border/85 bg-surface px-2.5 text-[13px] text-ink ' +
  'transition-[border-color,box-shadow] duration-150 hover:border-ink-soft/40 focus:border-accent focus:outline-none ' +
  'focus:ring-[3px] focus:ring-accent/20 disabled:opacity-50';

/** 分段控件：同一页里切视图用，不占一个导航位。 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  /** 同一页有两组分段时给读屏区分（tablist 的名字） */
  label?: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex rounded-[10px] border border-border/75 bg-muted/85 p-1">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={
              'rounded-[7px] px-3 py-1.5 text-[13px] transition-[background-color,color,box-shadow,transform] duration-150 ' +
              'ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[.97] ' +
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ' +
              (active ? 'bg-surface font-medium text-ink shadow-xs' : 'text-ink-soft hover:text-ink')
            }
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * 模态框。默认手机贴底、sm 起居中；`place="center"` 时手机也居中（日历日期详情）。
 * Esc 关闭，点遮罩关闭，打开时锁住 body 滚动。
 */
/** 开着的对话框，最后一个在最上面 */
const openDialogs: symbol[] = [];

export function Dialog({
  title,
  onClose,
  children,
  footer,
  maxWidth = 480,
  maxHeight = '88vh',
  place = 'sheet',
  titleBar = true,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  maxWidth?: number;
  /** 最大高度（CSS 长度）；智能家居详情在桌面上用 80vh */
  maxHeight?: string;
  place?: 'sheet' | 'center';
  /** false：不画自带的标题栏（内容自己带标题和关闭按钮，比如智能家居详情）；aria-label 仍用 title */
  titleBar?: boolean;
}) {
  // 叠着开的时候（比如入库弹窗里再开位置选择器）只有最上面那层响应 Escape。
  // onClose 放 ref 里：父组件每次重渲染都会给新的 onClose，不能因此重新挂监听、把自己挪到栈顶
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const token = Symbol('dialog');
    openDialogs.push(token);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && openDialogs[openDialogs.length - 1] === token) closeRef.current();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      openDialogs.splice(openDialogs.indexOf(token), 1);
      document.body.style.overflow = previous;
    };
  }, []);

  // 一定要挂到 body 上：<main> 有 view-transition-name，自带一个层叠上下文，
  // 对话框留在里面的话 z-50 只在 main 内部算数，手机底部标签栏（z-30）会盖住对话框的底部按钮。
  // Playwright 抓到的第一个真 bug 就是这个：手机上「保存」被标签栏挡着点不到。
  const centered = place === 'center';
  return createPortal(
    <div
      className={
        'fixed inset-0 z-50 flex justify-center bg-black/40 backdrop-blur-[3px] animate-[scrim-in_180ms_ease-out_both] ' +
        (centered ? 'items-center p-4' : 'items-end p-0 sm:items-center sm:p-4')
      }
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-dialog-place={place}
        style={{ maxWidth, maxHeight }}
        className={
          'flex w-full flex-col border border-border/85 bg-surface shadow-2xl ' +
          (centered
            ? 'rounded-2xl animate-[dialog-modal-in_200ms_cubic-bezier(0.23,1,0.32,1)_both]'
            : 'rounded-t-[20px] animate-[dialog-sheet-in_240ms_cubic-bezier(0.32,0.72,0,1)_both] sm:rounded-2xl sm:animate-[dialog-modal-in_200ms_cubic-bezier(0.23,1,0.32,1)_both]')
        }
      >
        {!centered ? (
          <div aria-hidden="true" className="flex justify-center pt-2 sm:hidden">
            <span className="h-1 w-9 rounded-full bg-border" />
          </div>
        ) : null}
        {titleBar ? (
        <div className="flex items-center gap-3 border-b border-border/70 px-4 py-3">
          <h2 className="flex-1 text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
          <button
            type="button"
            aria-label="关闭"
            onClick={onClose}
            className="-mr-2.5 -my-1.5 grid size-11 shrink-0 place-items-center rounded-xl text-ink-soft transition-[background-color,color,transform] duration-150 hover:bg-muted hover:text-ink active:scale-95"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        ) : null}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div>
        {footer ? (
          <div className="border-t border-border/70 bg-muted/20 px-4 py-3 pb-[calc(12px+env(safe-area-inset-bottom))] sm:pb-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

/**
 * 页面骨架。桌面上内容要把框填满：标题行固定在上面，下面这一块 flex-1，
 * 里面的面板自己撑高、自己滚。之前每页都是「一列内容顶在上面 + 下面一大片背景色」，
 * 数据一少就像页面没做完——空不空是数据的事，但空白该落在面板里，不该落在页面上。
 */
export function Page({
  title,
  subtitle,
  actions,
  toolbar,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  toolbar?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-full w-full max-w-[1180px] flex-col px-4 pb-24 pt-6 lg:mx-0 lg:px-8 lg:pb-8 lg:pt-7">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.025em] sm:text-[26px]">{title}</h1>
          {subtitle ? <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-soft">{subtitle}</p> : null}
        </div>
        {actions}
      </header>
      {toolbar ? <div className="mt-4 shrink-0">{toolbar}</div> : null}
      <div className="mt-5 flex min-h-0 flex-1 flex-col gap-4 lg:flex-row lg:items-stretch">
        {children}
      </div>
    </div>
  );
}

/** 撑满剩余高度、内部滚动的面板——控制台里的一块，不是文档里的一段。 */
export function Panel({
  children,
  className = '',
  title,
  right,
  grow = true,
}: {
  children: ReactNode;
  className?: string;
  title?: ReactNode;
  right?: ReactNode;
  /** false 表示按内容高度摆着，不去抢剩余空间（比如月历那块） */
  grow?: boolean;
}) {
  return (
    <section
      className={
        'surface-card flex min-h-0 flex-col overflow-hidden rounded-card border border-border/80 bg-surface ' +
        (grow ? 'flex-1 ' : 'flex-none ') +
        className
      }
    >
      {title ? (
        <div className="flex shrink-0 items-baseline justify-between gap-2 border-b border-border/65 bg-muted/20 px-4 py-2.5">
          <h2 className="truncate text-[13px] font-semibold tracking-[0.015em] text-ink-soft">{title}</h2>
          {right}
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </section>
  );
}

/** 空态居中摆在面板里，用统一暖纸水粉小景替代冰冷占位符，浅色融纸、深色收进柔光圆窗。 */
export function EmptyState({
  emoji,
  scene,
  title,
  hint,
}: {
  emoji?: string;
  scene?: EmptyScene;
  title: string;
  hint?: ReactNode;
}) {
  const art = EMPTY_SCENE_ART[scene ?? emptySceneForEmoji(emoji)];
  return (
    <div className="flex h-full min-h-[196px] flex-col items-center justify-center gap-2.5 px-6 py-9 text-center">
      <span aria-hidden="true" className="empty-spot size-24 shrink-0 sm:size-28">
        <img src={art} alt="" loading="lazy" className="empty-spot-img" />
      </span>
      <p className="text-sm font-medium text-ink">{title}</p>
      {hint ? <p className="max-w-[280px] text-[13px] leading-relaxed text-ink-soft">{hint}</p> : null}
    </div>
  );
}
