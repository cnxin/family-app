import { useRef, useState } from 'react';
import type { StorageLocation } from '@family/contracts';
import { uploadErrorMessage, uploadPhoto } from '../lib/api';
import { useSetLocationPhoto } from '../lib/queries';
import { pushToast } from '../lib/toast';
import { Button, Dialog } from './ui';

/** 房间和「未整理」系统节点不挂柜内照片；柜子、区域、层格都可以挂一张实拍图（I4）。 */
export function canHaveLocationPhoto(location: StorageLocation) {
  return location.kind !== 'room' && !location.systemKey;
}

export function LocationPhotoCard({ location }: { location: StorageLocation }) {
  const setPhoto = useSetLocationPhoto();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  if (!canHaveLocationPhoto(location)) return null;
  const archived = Boolean(location.archivedAt);
  if (archived && !location.imageUrl) return null;

  const busy = uploading || setPhoto.isPending;

  async function pickImage(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try {
      const imageUrl = await uploadPhoto(file);
      await setPhoto.mutateAsync({ id: location.id, imageUrl });
      pushToast(`已更新「${location.name}」的柜内实拍`, undefined, 'success');
    } catch (error) {
      pushToast(uploadErrorMessage(error, '照片没传上去，再试一次'), undefined, 'error');
    } finally {
      setUploading(false);
    }
  }

  function clearPhoto() {
    setPhoto.mutate(
      { id: location.id, imageUrl: null },
      {
        onSuccess: () => pushToast(`已移除「${location.name}」的柜内实拍`, undefined, 'success'),
        onError: (error) => pushToast(error.message, undefined, 'error'),
      },
    );
  }

  return (
    <>
      {!archived ? (
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          aria-label={`上传「${location.name}」柜内实拍照片`}
          className="hidden"
          onChange={(event) => {
            void pickImage(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      ) : null}
      {location.imageUrl ? (
        <section
          data-location-photo={location.id}
          className="overflow-hidden rounded-xl border border-border/70 bg-muted/35"
        >
          <button
            type="button"
            aria-label={`查看「${location.name}」柜内实拍大图`}
            onClick={() => setPreviewOpen(true)}
            className="group relative block w-full overflow-hidden bg-muted text-left"
          >
            <img
              src={location.imageUrl}
              alt={`${location.name}柜内实拍`}
              className="aspect-[16/10] w-full object-cover transition-transform duration-200 group-hover:scale-[1.015]"
            />
            <span className="pointer-events-none absolute bottom-2 left-2 rounded-full border border-border/60 bg-surface/90 px-2.5 py-0.5 text-[11.5px] font-medium text-ink shadow-sm backdrop-blur-sm">
              柜内实拍 · 点开看大图
            </span>
          </button>
          {!archived ? (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
              <span className="truncate text-[12px] text-ink-soft">不用逐件登记，一眼看清里面有什么</span>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  variant="ghost"
                  className="h-9 min-h-9 px-2.5 text-[12.5px]"
                  disabled={busy}
                  onClick={() => fileRef.current?.click()}
                >
                  {busy ? '上传中…' : '换一张'}
                </Button>
                <Button
                  variant="ghost"
                  className="h-9 min-h-9 px-2 text-[12.5px] text-ink-soft hover:text-danger"
                  disabled={busy}
                  onClick={clearPhoto}
                >
                  移除
                </Button>
              </div>
            </div>
          ) : null}
        </section>
      ) : (
        <div
          data-location-photo-empty={location.id}
          className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-border bg-muted/25 px-3 py-2"
        >
          <div className="min-w-0">
            <p className="text-[13px] font-medium">柜内实拍</p>
            <p className="truncate text-[11.5px] text-ink-soft">挂一张照片，找东西先看一眼</p>
          </div>
          <Button
            variant="outline"
            className="h-9 min-h-9 shrink-0 rounded-full px-3 text-[12.5px]"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
          >
            {busy ? '上传中…' : '拍张实拍图'}
          </Button>
        </div>
      )}
      {previewOpen && location.imageUrl ? (
        <Dialog
          title={`${location.pathLabel} · 柜内实拍`}
          onClose={() => setPreviewOpen(false)}
          maxWidth={720}
          place="center"
          footer={
            !archived ? (
              <div className="flex items-center justify-end gap-2">
                <Button variant="outline" disabled={busy} onClick={() => fileRef.current?.click()}>
                  {busy ? '上传中…' : '换一张'}
                </Button>
                <Button
                  variant="ghost"
                  className="text-danger"
                  disabled={busy}
                  onClick={() => {
                    setPreviewOpen(false);
                    clearPhoto();
                  }}
                >
                  移除照片
                </Button>
              </div>
            ) : undefined
          }
        >
          <img
            data-location-photo-full={location.id}
            src={location.imageUrl}
            alt={`${location.pathLabel}柜内实拍大图`}
            className="max-h-[68vh] w-full rounded-xl bg-muted object-contain"
          />
        </Dialog>
      ) : null}
    </>
  );
}
