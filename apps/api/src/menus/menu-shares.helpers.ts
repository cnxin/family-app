import { createHash } from 'node:crypto';
import type {
  MenuShareLinkView,
  MenuShareRequestView,
  PublicMenuShareRequest,
  PublicShareDish,
} from '@family/contracts';
import type { Dish, MenuShareLink, MenuShareRequest } from '../entities';

export function hashShareToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function normalizeDateOnly(value: string | Date): string {
  return value instanceof Date
    ? value.toISOString().slice(0, 10)
    : String(value).slice(0, 10);
}

export function mergeMenuItemNote(existing: string | null, addition: string): string {
  const base = existing?.trim() ?? '';
  const extra = addition.trim();
  if (!extra) return base;
  if (!base) return extra.slice(0, 200);
  if (base.includes(extra)) return base;
  return `${base}；${extra}`.slice(0, 200);
}

export function presentMenuShareLink(
  link: MenuShareLink,
  pendingCount: number,
  now = new Date(),
): MenuShareLinkView {
  const active = link.revokedAt == null && link.expiresAt.getTime() > now.getTime();
  return {
    id: link.id,
    householdId: link.householdId,
    menuDate: normalizeDateOnly(link.menuDate),
    mealType: link.mealType ?? null,
    title: link.title ?? null,
    createdById: link.createdById,
    createdByName: link.createdBy?.name ?? '家人',
    expiresAt: link.expiresAt.toISOString(),
    revokedAt: link.revokedAt ? link.revokedAt.toISOString() : null,
    isActive: active,
    pendingCount,
    createdAt: link.createdAt.toISOString(),
  };
}

export function presentMenuShareRequest(req: MenuShareRequest): MenuShareRequestView {
  return {
    id: req.id,
    shareLinkId: req.shareLinkId,
    menuDate: normalizeDateOnly(req.menuDate),
    mealType: req.mealType,
    dishId: req.dishId,
    dishName: req.dish.name,
    dishCategory: req.dish.category,
    dishPhotoUrl: req.dish.photoUrl ?? null,
    guestName: req.guestName,
    note: req.note ?? null,
    status: req.status,
    reviewedByName: req.reviewedBy?.name ?? null,
    reviewedAt: req.reviewedAt ? req.reviewedAt.toISOString() : null,
    adoptedMenuItemId: req.adoptedMenuItemId ?? null,
    createdAt: req.createdAt.toISOString(),
  };
}

export function presentPublicShareDish(dish: Dish): PublicShareDish {
  return {
    id: dish.id,
    name: dish.name,
    category: dish.category,
    photoUrl: dish.photoUrl ?? null,
    estMinutes: dish.estMinutes ?? null,
    difficulty: dish.difficulty,
  };
}

export function presentPublicShareRequest(req: MenuShareRequest): PublicMenuShareRequest {
  return {
    id: req.id,
    mealType: req.mealType,
    dishId: req.dishId,
    dishName: req.dish.name,
    dishCategory: req.dish.category,
    guestName: req.guestName,
    note: req.note ?? null,
    status: req.status,
    createdAt: req.createdAt.toISOString(),
  };
}
