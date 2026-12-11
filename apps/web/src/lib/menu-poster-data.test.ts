import { describe, expect, it } from 'vitest';
import type { Menu, MenuItem } from '@family/contracts';
import {
  buildMenuPosterModel,
  formatPosterDate,
  summarizeCategories,
  toggleFlavorTag,
} from './menu-poster-data';

function makeItem(overrides: Partial<MenuItem> & { id: string; name: string; category?: MenuItem['dish']['category'] }): MenuItem {
  const category = overrides.category ?? '荤菜';
  return {
    id: overrides.id,
    menuId: '00000000-0000-4000-8000-000000000001',
    dishId: `00000000-0000-4000-8000-${overrides.id.padStart(12, '0')}`,
    dish: {
      id: `00000000-0000-4000-8000-${overrides.id.padStart(12, '0')}`,
      householdId: '00000000-0000-4000-8000-000000000099',
      name: overrides.name,
      photoUrl: null,
      category,
      difficulty: 2,
      estMinutes: 25,
      note: null,
      recipeSteps: [],
      referenceLinks: [],
      isActive: true,
      createdBy: null,
      ingredients: [],
    },
    requestedById: '00000000-0000-4000-8000-000000000011',
    requestedBy: {
      id: '00000000-0000-4000-8000-000000000011',
      householdId: '00000000-0000-4000-8000-000000000099',
      name: '小美',
      avatarEmoji: '👧',
      role: 'member',
      prefersCooking: false,
    },
    note: overrides.note ?? null,
    status: overrides.status ?? 'pending',
    statusReason: null,
    assignedToId: null,
    assignedTo: null,
    recipeVariantId: null,
    recipeVariant: null,
    recipeSnapshot: overrides.recipeSnapshot ?? null,
    createdAt: '2026-12-03T10:00:00.000Z',
  };
}

function makeMenu(mealType: Menu['mealType'], items: MenuItem[]): Menu {
  return {
    id: `menu-${mealType}`,
    householdId: '00000000-0000-4000-8000-000000000099',
    date: '2026-12-06',
    mealType,
    status: 'open',
    chefId: '00000000-0000-4000-8000-000000000012',
    chef: {
      id: '00000000-0000-4000-8000-000000000012',
      householdId: '00000000-0000-4000-8000-000000000099',
      name: '老爸',
      avatarEmoji: '👨‍🍳',
      role: 'owner',
      prefersCooking: true,
    },
    completedAt: null,
    completedById: null,
    completedBy: null,
    items,
  };
}

describe('menu-poster-data', () => {
  it('formats poster date without timezone drift', () => {
    expect(formatPosterDate('2026-12-06')).toBe('12月6日 周日');
  });

  it('toggles quick flavor tags cleanly while keeping custom notes', () => {
    const step1 = toggleFlavorTag('多放葱花', '少盐');
    expect(step1).toBe('多放葱花 · 少盐');
    const step2 = toggleFlavorTag(step1, '炖软烂');
    expect(step2).toBe('多放葱花 · 少盐 · 炖软烂');
    const step3 = toggleFlavorTag(step2, '少盐');
    expect(step3).toBe('多放葱花 · 炖软烂');
  });

  it('summarizes dish categories in meal order', () => {
    expect(summarizeCategories(['素菜', '荤菜', '荤菜', '汤'])).toBe('2 荤 · 1 素 · 1 汤');
  });

  it('excludes rejected dishes, merges matching ingredients, and filters pantry staples by default', () => {
    const ribs = makeItem({
      id: '1',
      name: '红烧排骨',
      category: '荤菜',
      note: '炖软烂 · 少放糖',
      recipeSnapshot: {
        variantId: '00000000-0000-4000-8000-000000000101',
        name: '家庭默认做法',
        authorMemberId: null,
        authorName: null,
        note: null,
        estMinutes: 45,
        ingredients: [
          { ingredientId: 'i1', name: '排骨', category: '肉类', isPantryStaple: false, quantity: 500, unit: 'g' },
          { ingredientId: 'i2', name: '生抽', category: '调料', isPantryStaple: true, quantity: 2, unit: '勺' },
        ],
        steps: [],
        referenceLinks: [],
      },
    });
    const soup = makeItem({
      id: '2',
      name: '山药排骨汤',
      category: '汤',
      recipeSnapshot: {
        variantId: '00000000-0000-4000-8000-000000000102',
        name: '妈妈做法',
        authorMemberId: '00000000-0000-4000-8000-000000000013',
        authorName: '妈妈',
        note: null,
        estMinutes: 60,
        ingredients: [
          { ingredientId: 'i1', name: '排骨', category: '肉类', isPantryStaple: false, quantity: 300, unit: 'g' },
          { ingredientId: 'i3', name: '铁棍山药', category: '蔬菜', isPantryStaple: false, quantity: 1.5, unit: '根' },
        ],
        steps: [],
        referenceLinks: [],
      },
    });
    const rejectedDish = makeItem({ id: '3', name: '辣子鸡', category: '荤菜', status: 'rejected' });
    const noRecipeDish = makeItem({ id: '4', name: '清炒时蔬', category: '素菜' });

    const model = buildMenuPosterModel('2026-12-06', [makeMenu('dinner', [ribs, soup, rejectedDish, noRecipeDish])], {
      householdName: '幸福一家',
      scope: 'single',
      includeIngredients: true,
      showPeople: true,
    });

    expect(model.headerBadge).toBe('幸福一家 · 家宴菜单');
    expect(model.title).toBe('12月6日 周日 · 晚餐');
    expect(model.totalDishes).toBe(3);
    expect(model.subtitle).toContain('主厨：老爸');
    expect(model.sections[0]?.groups.map((g) => g.category)).toEqual(['荤菜', '素菜', '汤']);
    expect(model.ingredients).toEqual([
      { key: '排骨__g', name: '排骨', category: '肉类', quantityText: '800', unit: 'g' },
      { key: '铁棍山药__根', name: '铁棍山药', category: '蔬菜', quantityText: '1.5', unit: '根' },
    ]);
    expect(model.hiddenPantryCount).toBe(1);
    expect(model.untrackedDishNames).toEqual(['清炒时蔬']);
  });
});
