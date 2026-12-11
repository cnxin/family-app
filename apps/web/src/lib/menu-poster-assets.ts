import { DISH_CATEGORY_ART, GUEST_INVITE_BANNER_URL } from './visuals';

export function loadSafeImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 2500);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

export function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.closePath();
  ctx.clip();
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = img.naturalWidth * scale;
  const sh = img.naturalHeight * scale;
  ctx.drawImage(img, x + (w - sw) / 2, y + (h - sh) / 2, sw, sh);
  ctx.restore();
}

/** 绘制海报顶部温润家宴头图，底部柔和渐变融进暖白纸底。 */
export function drawPosterBanner(
  ctx: CanvasRenderingContext2D,
  banner: HTMLImageElement,
  canvasWidth: number,
  bannerHeight: number,
) {
  const pad = 18;
  const w = canvasWidth - pad * 2;
  drawCoverImage(ctx, banner, pad, pad, w, bannerHeight, 34);
  const fade = ctx.createLinearGradient(0, pad + bannerHeight * 0.25, 0, pad + bannerHeight);
  fade.addColorStop(0, 'rgba(250, 247, 242, 0.06)');
  fade.addColorStop(0.75, 'rgba(250, 247, 242, 0.78)');
  fade.addColorStop(1, '#FAF7F2');
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(pad, pad, w, bannerHeight, 34);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = fade;
  ctx.fillRect(pad, pad, w, bannerHeight);
  ctx.restore();
}

export async function preloadPosterAssets(
  photoUrls: Iterable<string>,
  categories: Iterable<string>,
): Promise<{
  banner: HTMLImageElement | null;
  photos: Map<string, HTMLImageElement>;
  categoryArt: Map<string, HTMLImageElement>;
}> {
  const photos = new Map<string, HTMLImageElement>();
  const categoryArt = new Map<string, HTMLImageElement>();
  const uniquePhotos = [...new Set(photoUrls)];
  const uniqueCategories = [...new Set(categories)].filter((cat) => Boolean(DISH_CATEGORY_ART[cat]));

  const [banner] = await Promise.all([
    loadSafeImage(GUEST_INVITE_BANNER_URL),
    ...uniquePhotos.map(async (url) => {
      const loaded = await loadSafeImage(url);
      if (loaded) photos.set(url, loaded);
    }),
    ...uniqueCategories.map(async (cat) => {
      const artUrl = DISH_CATEGORY_ART[cat];
      if (!artUrl) return;
      const loaded = await loadSafeImage(artUrl);
      if (loaded) categoryArt.set(cat, loaded);
    }),
  ]);

  return { banner, photos, categoryArt };
}
