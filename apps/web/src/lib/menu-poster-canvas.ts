import type { MenuPosterModel, PosterDishRow } from './menu-poster-data';
import { POSTER_CATEGORY_EMOJI } from './menu-poster-data';
import { drawCoverImage, drawPosterBanner, preloadPosterAssets } from './menu-poster-assets';

const FONT = '"PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Microsoft YaHei", system-ui, sans-serif';
const W = 1080;
const PAD = 48;
const CARD_W = W - PAD * 2;

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  if (!text) return [];
  const chars = [...text];
  const lines: string[] = [];
  let current = '';
  for (const ch of chars) {
    const next = current + ch;
    if (current && ctx.measureText(next).width > maxWidth) {
      lines.push(current);
      current = ch;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

interface MeasuredDish {
  row: PosterDishRow;
  nameLines: string[];
  metaLines: string[];
  noteLines: string[];
  height: number;
}

export async function renderMenuPosterBlob(
  model: MenuPosterModel,
  opts: { showPeople: boolean; showPhotos: boolean },
): Promise<Blob> {
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) throw new Error('浏览器不支持画布导出');

  const urls: string[] = [];
  const categories: string[] = [];
  if (opts.showPhotos) {
    for (const sec of model.sections) {
      for (const group of sec.groups) {
        for (const item of group.items) {
          if (item.photoUrl) urls.push(item.photoUrl);
          else categories.push(item.category);
        }
      }
    }
  }
  const { banner, photos: photoMap, categoryArt } = await preloadPosterAssets(urls, categories);

  const thumbSpace = opts.showPhotos ? 116 : 0;
  const textMaxW = CARD_W - 72 - thumbSpace;

  const measuredSections = model.sections.map((sec) => {
    const showMealBanner = model.sections.length > 1;
    let cardH = showMealBanner ? 92 : 28;

    const groups = sec.groups.map((group, gIdx) => {
      cardH += (gIdx > 0 ? 20 : 0) + 64;
      const items: MeasuredDish[] = group.items.map((row) => {
        mctx.font = `700 42px ${FONT}`;
        const nameLines = wrapLines(mctx, row.dishName, textMaxW);

        const metaParts: string[] = [];
        if (opts.showPeople && row.requestedByName) metaParts.push(`${row.requestedByName}点菜`);
        if (opts.showPeople && row.assignedToName) metaParts.push(`${row.assignedToName}掌勺`);
        if (row.variantLabel) metaParts.push(row.variantLabel);
        mctx.font = `500 26px ${FONT}`;
        const metaLines = metaParts.length ? wrapLines(mctx, metaParts.join(' · '), textMaxW) : [];

        mctx.font = `600 30px ${FONT}`;
        const noteLines = row.note ? wrapLines(mctx, `叮嘱：${row.note}`, textMaxW - 36) : [];

        const contentH =
          nameLines.length * 54 +
          (metaLines.length ? 8 + metaLines.length * 36 : 0) +
          (noteLines.length ? 14 + noteLines.length * 40 + 24 : 0);
        const minH = opts.showPhotos ? 100 : 60;
        const height = Math.max(contentH, minH) + 36;
        cardH += height;
        return { row, nameLines, metaLines, noteLines, height };
      });
      return { ...group, items };
    });

    cardH += 20;
    return { sec, showMealBanner, groups, cardH };
  });

  const hasIngredientsCard =
    model.ingredients.length > 0 || model.untrackedDishNames.length > 0 || model.hiddenPantryCount > 0;
  const ingRows = Math.ceil(model.ingredients.length / 2);
  mctx.font = `500 25px ${FONT}`;
  const untrackedLines = model.untrackedDishNames.length
    ? wrapLines(mctx, `注：${model.untrackedDishNames.join('、')} 暂未录入食材用量，请酌情准备`, CARD_W - 72)
    : [];
  const ingCardH = hasIngredientsCard
    ? 96 +
      ingRows * 68 +
      (model.ingredients.length === 0 ? 52 : 0) +
      (model.hiddenPantryCount > 0 ? 44 : 0) +
      (untrackedLines.length > 0 ? untrackedLines.length * 36 + 16 : 0) +
      28
    : 0;

  const bannerOffset = banner ? 156 : 0;
  let totalH = 260 + bannerOffset;
  for (const ms of measuredSections) totalH += ms.cardH + 32;
  if (hasIngredientsCard) totalH += ingCardH + 32;
  totalH += 84;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('画布初始化失败');

  ctx.fillStyle = '#FAF7F2';
  ctx.fillRect(0, 0, W, totalH);
  if (banner) drawPosterBanner(ctx, banner, W, 230);
  ctx.strokeStyle = '#E6DFD3';
  ctx.lineWidth = 3;
  roundRect(ctx, 18, 18, W - 36, totalH - 36, 36);
  ctx.stroke();

  let y = 64 + bannerOffset;
  ctx.font = `700 26px ${FONT}`;
  const badgeW = ctx.measureText(model.headerBadge).width + 48;
  ctx.fillStyle = '#E4F1EC';
  roundRect(ctx, (W - badgeW) / 2, y, badgeW, 48, 24);
  ctx.fill();
  ctx.fillStyle = '#18604C';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(model.headerBadge, W / 2, y + 25);

  y += 78;
  ctx.fillStyle = '#18181B';
  ctx.font = `800 52px ${FONT}`;
  ctx.fillText(model.title, W / 2, y + 26);

  y += 66;
  ctx.fillStyle = '#57534E';
  ctx.font = `600 30px ${FONT}`;
  ctx.fillText(model.subtitle, W / 2, y + 16);
  y += 52;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  for (const ms of measuredSections) {
    ctx.save();
    ctx.shadowColor = 'rgba(28, 25, 23, 0.05)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, PAD, y, CARD_W, ms.cardH, 28);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = '#E7E0D6';
    ctx.lineWidth = 2;
    roundRect(ctx, PAD, y, CARD_W, ms.cardH, 28);
    ctx.stroke();

    let cy = y;
    if (ms.showMealBanner) {
      ctx.fillStyle = '#F3EFE8';
      roundRect(ctx, PAD + 2, cy + 2, CARD_W - 4, 76, 26);
      ctx.fill();
      ctx.fillStyle = '#18181B';
      ctx.font = `800 34px ${FONT}`;
      ctx.fillText(`${ms.sec.mealLabel}（${ms.sec.itemCount} 道）`, PAD + 36, cy + 22);
      if (opts.showPeople && ms.sec.chefName) {
        ctx.fillStyle = '#18604C';
        ctx.font = `600 28px ${FONT}`;
        ctx.textAlign = 'right';
        ctx.fillText(`主厨：${ms.sec.chefName}`, PAD + CARD_W - 36, cy + 25);
        ctx.textAlign = 'left';
      }
      cy += 92;
    } else {
      cy += 28;
    }

    for (let gIdx = 0; gIdx < ms.groups.length; gIdx += 1) {
      const group = ms.groups[gIdx]!;
      if (gIdx > 0) cy += 20;

      ctx.fillStyle = '#18604C';
      ctx.font = `800 34px ${FONT}`;
      ctx.fillText(`${group.emoji} ${group.category}`, PAD + 36, cy + 12);
      ctx.strokeStyle = '#EFECE6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(PAD + 36, cy + 56);
      ctx.lineTo(PAD + CARD_W - 36, cy + 56);
      ctx.stroke();
      cy += 64;

      for (let iIdx = 0; iIdx < group.items.length; iIdx += 1) {
        const item = group.items[iIdx]!;
        const rowTop = cy + 18;
        const textX = PAD + 36 + thumbSpace;

        if (opts.showPhotos) {
          const loaded = item.row.photoUrl
            ? photoMap.get(item.row.photoUrl)
            : categoryArt.get(item.row.category);
          if (loaded) {
            drawCoverImage(ctx, loaded, PAD + 36, rowTop, 92, 92, 20);
          } else {
            ctx.fillStyle = '#F5F1EA';
            roundRect(ctx, PAD + 36, rowTop, 92, 92, 20);
            ctx.fill();
            ctx.font = `44px ${FONT}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(POSTER_CATEGORY_EMOJI[item.row.category] ?? '🍽️', PAD + 82, rowTop + 48);
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
          }
        }

        let ty = rowTop;
        ctx.fillStyle = '#18181B';
        ctx.font = `800 42px ${FONT}`;
        for (const line of item.nameLines) {
          ctx.fillText(line, textX, ty);
          ty += 54;
        }

        if (item.metaLines.length > 0) {
          ty += 6;
          ctx.fillStyle = '#57534E';
          ctx.font = `500 26px ${FONT}`;
          for (const line of item.metaLines) {
            ctx.fillText(line, textX, ty);
            ty += 36;
          }
        }

        if (item.noteLines.length > 0) {
          ty += 12;
          const boxH = item.noteLines.length * 40 + 22;
          ctx.fillStyle = '#FFF2E8';
          roundRect(ctx, textX, ty, textMaxW, boxH, 14);
          ctx.fill();
          ctx.strokeStyle = '#FDBA74';
          ctx.lineWidth = 2;
          roundRect(ctx, textX, ty, textMaxW, boxH, 14);
          ctx.stroke();

          ctx.fillStyle = '#B43403';
          ctx.font = `700 30px ${FONT}`;
          let ny = ty + 11;
          for (const line of item.noteLines) {
            ctx.fillText(line, textX + 18, ny);
            ny += 40;
          }
        }

        cy += item.height;
        if (iIdx < group.items.length - 1) {
          ctx.strokeStyle = '#F4F1EB';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(PAD + 36, cy);
          ctx.lineTo(PAD + CARD_W - 36, cy);
          ctx.stroke();
        }
      }
    }

    y += ms.cardH + 32;
  }

  if (hasIngredientsCard) {
    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, PAD, y, CARD_W, ingCardH, 28);
    ctx.fill();
    ctx.strokeStyle = '#CFE3DC';
    ctx.lineWidth = 3;
    roundRect(ctx, PAD, y, CARD_W, ingCardH, 28);
    ctx.stroke();

    let iy = y + 30;
    ctx.fillStyle = '#18181B';
    ctx.font = `800 36px ${FONT}`;
    ctx.fillText(`🛒 买菜备料清单（${model.ingredients.length} 项）`, PAD + 36, iy);
    iy += 64;

    if (model.ingredients.length === 0) {
      ctx.fillStyle = '#57534E';
      ctx.font = `500 28px ${FONT}`;
      ctx.fillText('本餐菜品暂无需要额外采购的主料', PAD + 36, iy);
      iy += 52;
    } else {
      const colW = (CARD_W - 96) / 2;
      for (let i = 0; i < model.ingredients.length; i += 1) {
        const ing = model.ingredients[i]!;
        const col = i % 2;
        const row = Math.floor(i / 2);
        const ix = PAD + 36 + col * (colW + 24);
        const ry = iy + row * 68;

        ctx.strokeStyle = '#18604C';
        ctx.lineWidth = 3;
        roundRect(ctx, ix, ry + 8, 28, 28, 7);
        ctx.stroke();

        ctx.fillStyle = '#18181B';
        ctx.font = `700 31px ${FONT}`;
        const qtyLabel = `${ing.quantityText}${ing.unit}`;
        const qtyW = ctx.measureText(qtyLabel).width;
        const maxNameW = colW - 44 - qtyW - 16;
        let displayName = ing.name;
        while (displayName.length > 1 && ctx.measureText(displayName).width > maxNameW) {
          displayName = `${displayName.slice(0, -2)}…`;
        }
        ctx.fillText(displayName, ix + 40, ry + 4);

        ctx.fillStyle = '#18604C';
        ctx.font = `700 30px ${FONT}`;
        ctx.textAlign = 'right';
        ctx.fillText(qtyLabel, ix + colW, ry + 5);
        ctx.textAlign = 'left';
      }
      iy += ingRows * 68;
    }

    if (model.hiddenPantryCount > 0) {
      ctx.fillStyle = '#78716C';
      ctx.font = `500 25px ${FONT}`;
      ctx.fillText(`· 已自动省去油、盐、生抽等家里常备调料`, PAD + 36, iy + 8);
      iy += 44;
    }
    if (untrackedLines.length > 0) {
      ctx.fillStyle = '#B45309';
      ctx.font = `600 25px ${FONT}`;
      for (const line of untrackedLines) {
        ctx.fillText(line, PAD + 36, iy + 8);
        iy += 36;
      }
    }

    y += ingCardH + 32;
  }

  ctx.fillStyle = '#8C857B';
  ctx.font = `500 24px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('由家庭「小管家」生成 · 大字清爽版，长按或点开原图更清晰', W / 2, y + 14);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('导出图片编码失败'));
    }, 'image/png');
  });
}
