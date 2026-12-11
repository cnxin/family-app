import { useEffect, useMemo, useState } from 'react';
import type { MealType, Menu } from '@family/contracts';
import { canCopyImage, canShareFiles, copyImageBlob, shareImageFile } from '../lib/clipboard';
import { MEAL_LABELS, useMenusOfDate } from '../lib/queries';
import { buildMenuPosterModel } from '../lib/menu-poster-data';
import { renderMenuPosterBlob } from '../lib/menu-poster-canvas';
import { pushToast } from '../lib/toast';
import { Button, Checkbox, Dialog, Segmented } from './ui';

export function MenuPosterDialog({
  date,
  defaultMealType,
  initialScope = 'single',
  currentMenu,
  dayMenus: externalDayMenus,
  onClose,
}: {
  date: string;
  defaultMealType?: MealType;
  initialScope?: 'single' | 'day';
  currentMenu?: Menu | null;
  dayMenus?: Menu[];
  onClose: () => void;
}) {
  const [scope, setScope] = useState<'single' | 'day'>(initialScope);
  const [includeIngredients, setIncludeIngredients] = useState(true);
  const [showPeople, setShowPeople] = useState(true);
  const [showPhotos, setShowPhotos] = useState(true);

  const fetchedDay = useMenusOfDate(date);
  const allDayMenus = useMemo(
    () => externalDayMenus ?? fetchedDay.data ?? [],
    [externalDayMenus, fetchedDay.data],
  );

  const targetMenus = useMemo(() => {
    if (scope === 'day') return allDayMenus;
    if (currentMenu) return [currentMenu];
    const matched = defaultMealType
      ? allDayMenus.find((menu) => menu.mealType === defaultMealType)
      : allDayMenus.find((menu) => menu.items.some((item) => item.status !== 'rejected'));
    return matched ? [matched] : [];
  }, [scope, allDayMenus, currentMenu, defaultMealType]);

  const dayActiveCount = useMemo(
    () =>
      allDayMenus.reduce(
        (sum, menu) => sum + menu.items.filter((item) => item.status !== 'rejected').length,
        0,
      ),
    [allDayMenus],
  );

  const model = useMemo(
    () =>
      buildMenuPosterModel(date, targetMenus, {
        scope,
        includeIngredients,
        showPeople,
      }),
    [date, targetMenus, scope, includeIngredients, showPeople],
  );

  const renderKey = useMemo(
    () => JSON.stringify({ model, showPeople, showPhotos }),
    [model, showPeople, showPhotos],
  );

  const [completed, setCompleted] = useState<{
    key: string;
    blob: Blob | null;
    url: string | null;
    error: string | null;
  }>({ key: '', blob: null, url: null, error: null });

  useEffect(() => {
    if (model.totalDishes === 0) return;
    let cancelled = false;
    let objectUrl: string | null = null;

    renderMenuPosterBlob(model, { showPeople, showPhotos })
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setCompleted({ key: renderKey, blob, url: objectUrl, error: null });
      })
      .catch((err) => {
        if (cancelled) return;
        setCompleted({
          key: renderKey,
          blob: null,
          url: null,
          error: err instanceof Error ? err.message : '生成菜单图片失败',
        });
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [model, showPeople, showPhotos, renderKey]);

  const isCurrent = completed.key === renderKey;
  const activeBlob = isCurrent ? completed.blob : null;
  const activeUrl = isCurrent ? completed.url : null;
  const activeError = isCurrent ? completed.error : null;
  const rendering = model.totalDishes > 0 && !isCurrent;

  const fileName = useMemo(() => {
    const suffix =
      scope === 'single' && defaultMealType ? MEAL_LABELS[defaultMealType] : '今日菜单';
    return `我家菜单-${date}-${suffix}.png`;
  }, [date, scope, defaultMealType]);

  const supportsShare = useMemo(() => canShareFiles(), []);
  const supportsClipboardImg = useMemo(() => canCopyImage(), []);

  function handleDownload() {
    if (!activeUrl) return;
    navigator.vibrate?.(10);
    const link = document.createElement('a');
    link.href = activeUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    pushToast('菜单图片已开始下载，可直接发给爸妈', undefined, 'success');
  }

  async function handleSystemShare() {
    if (!activeBlob) return;
    const file = new File([activeBlob], fileName, { type: 'image/png' });
    const outcome = await shareImageFile(
      file,
      model.title,
      `${model.title}（${model.subtitle}）`,
    );
    if (outcome === 'failed') handleDownload();
  }

  async function handleCopyImage() {
    if (!activeBlob) return;
    if (await copyImageBlob(activeBlob)) {
      navigator.vibrate?.(10);
      pushToast('图片已复制，去微信直接粘贴发送即可', undefined, 'success');
    } else {
      pushToast('当前浏览器限制直接复制图片，请点击保存或长按图片转发', undefined, 'info');
    }
  }

  return (
    <Dialog
      title="导出菜单图给家人"
      onClose={onClose}
      maxWidth={540}
      footer={
        <div className="flex flex-wrap items-center gap-2">
          {supportsShare ? (
            <Button
              className="flex-1"
              disabled={!activeBlob || rendering}
              onClick={() => void handleSystemShare()}
            >
              转发到微信 / 分享
            </Button>
          ) : null}
          <Button
            variant={supportsShare ? 'outline' : 'primary'}
            className="flex-1"
            disabled={!activeUrl || rendering}
            onClick={handleDownload}
          >
            保存菜单图片
          </Button>
          {supportsClipboardImg ? (
            <Button
              variant="outline"
              disabled={!activeBlob || rendering}
              onClick={() => void handleCopyImage()}
            >
              复制图片
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {defaultMealType ? (
            <Segmented
              label="导出范围"
              value={scope}
              options={[
                { value: 'single', label: `只导${MEAL_LABELS[defaultMealType]}` },
                { value: 'day', label: `全天汇总（${dayActiveCount}道）` },
              ]}
              onChange={setScope}
            />
          ) : null}
          <span className="text-[12px] text-ink-soft">大字暖底 · 适合长辈看单买菜</span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border/80 bg-muted/25 px-3 py-2 text-[13px]">
            <Checkbox
              label="附带买菜备料单"
              checked={includeIngredients}
              onChange={() => setIncludeIngredients((v) => !v)}
            />
            <span>附带买菜清单</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border/80 bg-muted/25 px-3 py-2 text-[13px]">
            <Checkbox
              label="显示点菜人与主厨"
              checked={showPeople}
              onChange={() => setShowPeople((v) => !v)}
            />
            <span>显示谁点/主厨</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border/80 bg-muted/25 px-3 py-2 text-[13px]">
            <Checkbox
              label="显示菜品缩略图"
              checked={showPhotos}
              onChange={() => setShowPhotos((v) => !v)}
            />
            <span>显示菜品配图</span>
          </label>
        </div>

        {model.totalDishes === 0 ? (
          <div className="rounded-xl border border-border bg-muted/35 px-4 py-10 text-center text-sm text-ink-soft">
            所选范围还没有点好的菜，先挑几道菜再来生成菜单图吧。
          </div>
        ) : activeError ? (
          <div className="rounded-xl border border-danger/30 bg-warm-soft/50 px-4 py-6 text-center text-sm text-danger">
            {activeError}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-border/80 bg-muted/40 p-3">
            {activeUrl ? (
              <img
                src={activeUrl}
                alt={`${model.title}预览图`}
                data-poster-preview
                className="max-h-[52vh] w-auto rounded-lg shadow-md ring-1 ring-black/5"
              />
            ) : (
              <div className="flex h-64 items-center justify-center text-sm text-ink-soft">
                正在排版生成高清菜单图…
              </div>
            )}
            <p className="text-center text-[12px] text-ink-soft">
              手机浏览器或微信内可直接<b>长按上方图片</b>保存到相册或转发给父母
            </p>
          </div>
        )}
      </div>
    </Dialog>
  );
}
