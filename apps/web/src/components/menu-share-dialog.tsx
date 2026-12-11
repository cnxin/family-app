import { useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type { CreatedMenuShare, MealType } from '@family/contracts';
import { useAuth } from '../lib/auth';
import { copyText, selectText } from '../lib/clipboard';
import { formatPosterDate } from '../lib/menu-poster-data';
import {
  MEAL_LABELS,
  useCreateMenuShare,
  useExternalAccessSettings,
  useMenuShares,
  useRevokeMenuShare,
} from '../lib/queries';
import { pushToast } from '../lib/toast';
import { Button, Dialog, Input, Segmented } from './ui';

const CUSTOM_ORIGIN_KEY = 'family:share-custom-origin';

function readCustomOrigin(): string {
  try {
    return window.localStorage.getItem(CUSTOM_ORIGIN_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveCustomOrigin(value: string) {
  try {
    window.localStorage.setItem(CUSTOM_ORIGIN_KEY, value);
  } catch {
    // 忽略
  }
}

function cleanOrigin(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export function MenuShareDialog({
  date,
  defaultMealType,
  onClose,
}: {
  date: string;
  defaultMealType?: MealType;
  onClose: () => void;
}) {
  const { session } = useAuth();
  const isAdmin = session?.member.role === 'owner' || session?.member.role === 'admin';
  const extSettings = useExternalAccessSettings(isAdmin);
  const shares = useMenuShares(date);
  const createShare = useCreateMenuShare(date);
  const revokeShare = useRevokeMenuShare(date);

  const [scope, setScope] = useState<'meal' | 'all'>(defaultMealType ? 'meal' : 'all');
  const [title, setTitle] = useState('');
  const [hours, setHours] = useState<number>(48);
  const [created, setCreated] = useState<CreatedMenuShare | null>(null);
  const [copyHint, setCopyHint] = useState<string | null>(null);

  const browserOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const isLoopback =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  const tailscaleUrl = cleanOrigin(extSettings.data?.publicUrl ?? '');

  const [originMode, setOriginMode] = useState<'current' | 'tailscale' | 'custom'>(() =>
    isLoopback && readCustomOrigin() ? 'custom' : 'current',
  );
  const [customOrigin, setCustomOrigin] = useState(readCustomOrigin);
  const linkRef = useRef<HTMLElement>(null);

  const effectiveOrigin = useMemo(() => {
    if (originMode === 'tailscale' && tailscaleUrl) return tailscaleUrl;
    if (originMode === 'custom' && cleanOrigin(customOrigin)) return cleanOrigin(customOrigin);
    return browserOrigin;
  }, [originMode, tailscaleUrl, customOrigin, browserOrigin]);

  const shareUrl = created ? `${effectiveOrigin}/share/menu/${created.shareToken}` : '';
  const activeShares = (shares.data?.shares ?? []).filter((s) => s.isActive);

  function handleGenerate() {
    createShare.mutate(
      {
        menuDate: date,
        mealType: scope === 'meal' && defaultMealType ? defaultMealType : null,
        title: title.trim() || null,
        expiresInHours: hours,
      },
      {
        onSuccess: (res) => {
          setCreated(res);
          if (isLoopback && tailscaleUrl) setOriginMode('tailscale');
        },
      },
    );
  }

  async function handleCopyUrl(withInviteCopy: boolean) {
    if (!shareUrl) return;
    const dateText = formatPosterDate(date);
    const mealText =
      created?.share.mealType ? MEAL_LABELS[created.share.mealType] : '三餐';
    const text = withInviteCopy
      ? `${session?.member.name ?? '家里'}邀你看看 ${dateText}${mealText}吃点啥，点开链接挑几道想吃的菜 👉 ${shareUrl}`
      : shareUrl;
    if (await copyText(text)) {
      navigator.vibrate?.(10);
      setCopyHint(null);
      pushToast(withInviteCopy ? '微信邀请文案已复制' : '点菜链接已复制', undefined, 'success');
      return;
    }
    selectText(linkRef.current);
    setCopyHint('当前浏览器不支持自动写入剪贴板，上方链接已全选，请长按或按 ⌘C 复制');
  }

  return (
    <Dialog
      title={created ? '点菜分享链接已生成' : '分享给亲友一起点菜'}
      onClose={onClose}
      maxWidth={500}
      footer={
        created ? (
          <div className="flex flex-wrap gap-2">
            <Button className="flex-1" onClick={() => void handleCopyUrl(false)}>
              复制链接
            </Button>
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => void handleCopyUrl(true)}
            >
              复制邀请文案
            </Button>
            <Button variant="ghost" onClick={onClose}>
              完成
            </Button>
          </div>
        ) : (
          <Button
            className="w-full"
            disabled={createShare.isPending}
            onClick={handleGenerate}
          >
            {createShare.isPending ? '生成中…' : '生成点菜链接与二维码'}
          </Button>
        )
      }
    >
      {created ? (
        <div className="flex flex-col gap-3.5">
          <p className="text-[13px] leading-relaxed text-ink-soft">
            亲友无需登录，打开即可浏览家常菜并勾选口味提交；点的菜会先进入<b>「待确认」列表</b>，由家里人点一下采纳。
            <b className="text-ink"> 明文链接仅显示这一次</b>。
          </p>

          {(tailscaleUrl || isLoopback) ? (
            <div className="flex flex-col gap-2 rounded-xl border border-border/80 bg-muted/30 p-3">
              <span className="text-[12px] font-medium text-ink-soft">选择接收人可访问的网络入口</span>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  aria-pressed={originMode === 'current'}
                  onClick={() => setOriginMode('current')}
                  className={
                    'rounded-full border px-2.5 py-1 text-[12px] transition-colors ' +
                    (originMode === 'current'
                      ? 'border-accent bg-accent-soft font-medium text-accent'
                      : 'border-border bg-surface text-ink-soft')
                  }
                >
                  当前地址（{window.location.host}）
                </button>
                {tailscaleUrl ? (
                  <button
                    type="button"
                    aria-pressed={originMode === 'tailscale'}
                    onClick={() => setOriginMode('tailscale')}
                    className={
                      'rounded-full border px-2.5 py-1 text-[12px] transition-colors ' +
                      (originMode === 'tailscale'
                        ? 'border-accent bg-accent-soft font-medium text-accent'
                        : 'border-border bg-surface text-ink-soft')
                    }
                  >
                    Tailscale 地址
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-pressed={originMode === 'custom'}
                  onClick={() => setOriginMode('custom')}
                  className={
                    'rounded-full border px-2.5 py-1 text-[12px] transition-colors ' +
                    (originMode === 'custom'
                      ? 'border-accent bg-accent-soft font-medium text-accent'
                      : 'border-border bg-surface text-ink-soft')
                  }
                >
                  指定局域网 IP
                </button>
              </div>
              {isLoopback && originMode === 'current' ? (
                <p className="text-[12px] text-warm">
                  ⚠ 当前是本机 {window.location.hostname}，别的手机扫这个码打不开，建议切到局域网 IP 或 Tailscale 地址。
                </p>
              ) : null}
              {originMode === 'custom' ? (
                <Input
                  value={customOrigin}
                  placeholder="如 http://192.168.1.50:8088"
                  onChange={(e) => {
                    setCustomOrigin(e.target.value);
                    saveCustomOrigin(e.target.value);
                  }}
                  className="h-9 font-mono text-[12.5px]"
                />
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-col items-center gap-2 rounded-xl border border-border/80 bg-muted/25 py-4">
            <div className="rounded-xl border border-border bg-white p-3 shadow-xs">
              <QRCodeSVG value={shareUrl} size={172} bgColor="#ffffff" fgColor="#111827" />
            </div>
            <p className="px-4 text-center text-[12px] text-ink-soft">
              连着家里同一 Wi-Fi 或已接入 Tailscale 的手机可直接扫码选菜
            </p>
          </div>

          <code
            ref={linkRef}
            data-share-url
            className="select-all break-all rounded-lg border border-border/75 bg-muted/60 px-3 py-2.5 font-mono text-[12.5px] text-ink"
          >
            {shareUrl}
          </code>
          {copyHint ? <p className="text-[12px] text-warm">{copyHint}</p> : null}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="rounded-xl border border-border/75 bg-muted/25 px-3.5 py-2.5 text-[13px] text-ink-soft">
            目标日期：<b className="text-ink">{formatPosterDate(date)}</b>
            {' · '}亲友选好的菜会进入<b>「待确认」列表</b>，确认后才写入正式菜单。
          </div>

          {defaultMealType ? (
            <div>
              <span className="mb-1.5 block text-[12px] font-medium text-ink-soft">开放哪一餐</span>
              <Segmented
                label="分享餐次范围"
                value={scope}
                options={[
                  { value: 'meal', label: `只点${MEAL_LABELS[defaultMealType]}` },
                  { value: 'all', label: '早午晚三餐皆可' },
                ]}
                onChange={setScope}
              />
            </div>
          ) : null}

          <label className="block">
            <span className="mb-1.5 block text-[12px] font-medium text-ink-soft">
              招呼语（选填）
            </span>
            <Input
              value={title}
              maxLength={120}
              placeholder="比如：周日晚上来家里吃饭，挑几道爱吃的～"
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>

          <div>
            <span className="mb-1.5 block text-[12px] font-medium text-ink-soft">链接有效期</span>
            <div className="flex flex-wrap gap-2">
              {[
                { label: '24 小时', value: 24 },
                { label: '48 小时', value: 48 },
                { label: '7 天', value: 168 },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={hours === opt.value}
                  onClick={() => setHours(opt.value)}
                  className={
                    'h-9 rounded-full border px-3.5 text-[13px] transition-colors ' +
                    (hours === opt.value
                      ? 'border-accent bg-accent-soft font-medium text-accent'
                      : 'border-border bg-surface text-ink-soft hover:bg-muted')
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {activeShares.length > 0 ? (
            <div className="border-t border-border pt-3">
              <p className="mb-2 text-[12px] font-medium text-ink-soft">
                这天正在开放的分享链接（{activeShares.length}）
              </p>
              <ul className="flex flex-col gap-2">
                {activeShares.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border/75 bg-muted/20 px-3 py-2 text-[12.5px]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-ink">
                        {item.mealType ? `仅${MEAL_LABELS[item.mealType]}` : '全天三餐'}
                        {item.title ? ` · ${item.title}` : ''}
                      </p>
                      <p className="text-[11.5px] text-ink-soft">
                        {item.createdByName}创建
                        {item.pendingCount > 0 ? ` · ${item.pendingCount} 道待确认` : ''}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      className="h-8 shrink-0 px-2.5 text-[12px] text-ink-soft hover:text-danger"
                      disabled={revokeShare.isPending}
                      onClick={() => revokeShare.mutate(item.id)}
                    >
                      关闭链接
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </Dialog>
  );
}
