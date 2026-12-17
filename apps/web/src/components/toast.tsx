import { useEffect, useState } from 'react';
import type { Toast, ToastTone } from '../lib/toast';
import { dismissToast, subscribeToasts } from '../lib/toast';

// 语气只改颜色点、边框和读屏的打断程度：失败打断（assertive），成功 / 信息不打断（polite）。
// role 一律是 alert（页面行为与原来一致，用例也按 alert 找提示）。
const TONE: Record<ToastTone, { dot: string; border: string; live: 'assertive' | 'polite' }> = {
  success: { dot: 'bg-accent', border: 'border-border/85', live: 'polite' },
  info: { dot: 'bg-ink-soft/65', border: 'border-border/85', live: 'polite' },
  error: { dot: 'bg-danger', border: 'border-danger/35', live: 'assertive' },
};

/** 提示停在屏幕下方；失败的带 requestId——报问题时把它给我，我能直接定位那条请求。 */
export function ToastHost() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  useEffect(() => subscribeToasts(setToasts), []);
  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(84px+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 px-4 pb-2 lg:bottom-0 lg:pb-4">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="alert"
          aria-live={TONE[toast.tone].live}
          data-tone={toast.tone}
          className={`pointer-events-auto flex w-full max-w-[500px] items-center gap-3 rounded-2xl border bg-surface/95 px-4 py-2.5 shadow-xl backdrop-blur-xl animate-[toast-in_200ms_cubic-bezier(0.23,1,0.32,1)_both] ${TONE[toast.tone].border}`}
        >
          <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${TONE[toast.tone].dot}`} />
          <div className="min-w-0 flex-1 py-0.5">
            <p className="text-sm font-medium text-ink">{toast.message}</p>
            {toast.requestId ? (
              <p className="mt-0.5 font-mono text-[11px] text-ink-soft">{toast.requestId}</p>
            ) : null}
          </div>
          {toast.action ? (
            <button
              type="button"
              className="min-h-11 shrink-0 rounded-lg px-2.5 text-sm font-semibold text-accent transition-colors duration-150 hover:bg-accent-soft active:scale-95"
              onClick={() => {
                toast.action!.run();
                dismissToast(toast.id);
              }}
            >
              {toast.action.label}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            className="min-h-11 shrink-0 rounded-lg px-2.5 py-1 text-[13px] text-ink-soft transition-colors duration-150 hover:bg-muted hover:text-ink active:scale-95"
          >
            知道了
          </button>
        </div>
      ))}
    </div>
  );
}
