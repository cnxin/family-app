import type { DishCategory, IngredientCategory, MealType, Menu, MenuItem } from '@family/contracts';
import { DISH_CATEGORIES } from '@family/contracts';
import { avatarText } from './visuals';

export const POSTER_MEAL_LABELS: Record<MealType, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
};

export const POSTER_CATEGORY_EMOJI: Record<DishCategory, string> = {
  荤菜: '🍖',
  素菜: '🥬',
  汤: '🥣',
  主食: '🍚',
  甜品: '🍮',
};

const MARKET_CATEGORY_ORDER: Record<string, number> = {
  肉类: 0,
  海鲜: 1,
  蔬菜: 2,
  蛋奶: 3,
  主食: 4,
  其他: 5,
  调料: 6,
};

export const QUICK_FLAVOR_TAGS = ['少盐', '少油', '免辣', '微辣', '炖软烂'] as const;

export function toggleFlavorTag(note: string, tag: string): string {
  const parts = note
    .split(/\s*(?:·|、|，|,)\s*/)
    .map((item) => item.trim())
    .filter(Boolean);
  const exists = parts.includes(tag);
  const next = exists ? parts.filter((item) => item !== tag) : [...parts, tag];
  return next.join(' · ');
}

export function hasFlavorTag(note: string, tag: string): boolean {
  return note
    .split(/\s*(?:·|、|，|,)\s*/)
    .map((item) => item.trim())
    .includes(tag);
}

export function formatQuantity(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/\.?0+$/, '');
}

export function summarizeCategories(categories: DishCategory[]): string {
  if (categories.length === 0) return '';
  const counts = new Map<DishCategory, number>();
  for (const cat of categories) {
    counts.set(cat, (counts.get(cat) ?? 0) + 1);
  }
  const shortLabel: Record<DishCategory, string> = {
    荤菜: '荤',
    素菜: '素',
    汤: '汤',
    主食: '主食',
    甜品: '甜品',
  };
  return DISH_CATEGORIES.filter((cat) => (counts.get(cat) ?? 0) > 0)
    .map((cat) => `${counts.get(cat)} ${shortLabel[cat]}`)
    .join(' · ');
}

export interface PosterDishRow {
  id: string;
  dishName: string;
  category: DishCategory;
  photoUrl: string | null;
  note: string | null;
  requestedByName: string | null;
  assignedToName: string | null;
  variantLabel: string | null;
}

export interface PosterCategoryGroup {
  category: DishCategory;
  emoji: string;
  items: PosterDishRow[];
}

export interface PosterMealSection {
  mealType: MealType;
  mealLabel: string;
  chefName: string | null;
  itemCount: number;
  groups: PosterCategoryGroup[];
}

export interface PosterIngredientRow {
  key: string;
  name: string;
  category: IngredientCategory | string;
  quantityText: string;
  unit: string;
}

export interface MenuPosterOptions {
  householdName?: string | null;
  scope: 'single' | 'day';
  includeIngredients: boolean;
  includePantryStaples?: boolean;
  showPeople: boolean;
}

export interface MenuPosterModel {
  headerBadge: string;
  title: string;
  subtitle: string;
  totalDishes: number;
  sections: PosterMealSection[];
  ingredients: PosterIngredientRow[];
  hiddenPantryCount: number;
  untrackedDishNames: string[];
}

export function formatPosterDate(dateOnlyStr: string): string {
  const [year, month, day] = dateOnlyStr.split('-').map(Number);
  if (!year || !month || !day) return dateOnlyStr;
  const local = new Date(year, month - 1, day);
  const weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][local.getDay()] ?? '';
  return `${month}月${day}日 ${weekday}`.trim();
}

function toPosterDishRow(item: MenuItem): PosterDishRow {
  const snap = item.recipeSnapshot;
  let variantLabel: string | null = null;
  if (snap) {
    if (snap.authorName) variantLabel = `${snap.authorName}做法`;
    else if (snap.name && snap.name !== '家庭默认做法' && snap.name !== '默认做法') {
      variantLabel = snap.name;
    }
  }
  return {
    id: item.id,
    dishName: item.dish.name,
    category: item.dish.category,
    photoUrl: item.dish.photoUrl ?? null,
    note: item.note?.trim() || null,
    requestedByName: item.requestedBy?.name ?? null,
    assignedToName: item.assignedTo?.name ?? null,
    variantLabel,
  };
}

export function buildMenuPosterModel(
  date: string,
  menus: Menu[],
  options: MenuPosterOptions,
): MenuPosterModel {
  const mealOrder: Record<MealType, number> = { breakfast: 0, lunch: 1, dinner: 2 };
  const sortedMenus = [...menus].sort((a, b) => mealOrder[a.mealType] - mealOrder[b.mealType]);

  const sections: PosterMealSection[] = [];
  const allActiveItems: MenuItem[] = [];

  for (const menu of sortedMenus) {
    const active = menu.items.filter((item) => item.status !== 'rejected');
    if (active.length === 0 && options.scope === 'day') continue;
    allActiveItems.push(...active);

    const groups: PosterCategoryGroup[] = [];
    for (const category of DISH_CATEGORIES) {
      const catItems = active.filter((item) => item.dish.category === category).map(toPosterDishRow);
      if (catItems.length > 0) {
        groups.push({
          category,
          emoji: POSTER_CATEGORY_EMOJI[category],
          items: catItems,
        });
      }
    }

    sections.push({
      mealType: menu.mealType,
      mealLabel: POSTER_MEAL_LABELS[menu.mealType],
      chefName: menu.chef ? `${avatarText(menu.chef.avatarEmoji)} ${menu.chef.name}`.trim() : null,
      itemCount: active.length,
      groups,
    });
  }

  const dateText = formatPosterDate(date);
  const singleMeal = options.scope === 'single' && sortedMenus[0] ? sortedMenus[0] : null;
  const title = singleMeal
    ? `${dateText} · ${POSTER_MEAL_LABELS[singleMeal.mealType]}`
    : `${dateText} · 今日菜单`;

  const structureText = summarizeCategories(allActiveItems.map((item) => item.dish.category));
  const subtitleParts = [`共 ${allActiveItems.length} 道菜`];
  if (structureText) subtitleParts.push(structureText);
  if (options.showPeople && singleMeal?.chef) {
    subtitleParts.push(`主厨：${singleMeal.chef.name}`);
  }

  const ingredientMap = new Map<
    string,
    { name: string; category: string; quantity: number; unit: string }
  >();
  let hiddenPantryCount = 0;
  const untrackedSet = new Set<string>();

  if (options.includeIngredients) {
    for (const item of allActiveItems) {
      const snapIngredients = item.recipeSnapshot?.ingredients;
      const fallbackIngredients = item.dish.ingredients?.map((row) => ({
        ingredientId: row.ingredientId,
        name: row.ingredient.name,
        category: row.ingredient.category,
        isPantryStaple: row.ingredient.isPantryStaple,
        quantity: Number(row.quantity),
        unit: row.unit,
      }));
      const source =
        snapIngredients && snapIngredients.length > 0 ? snapIngredients : fallbackIngredients;

      if (!source || source.length === 0) {
        untrackedSet.add(item.dish.name);
        continue;
      }

      for (const ing of source) {
        if (ing.isPantryStaple && !options.includePantryStaples) {
          hiddenPantryCount += 1;
          continue;
        }
        const cleanName = ing.name.trim();
        const cleanUnit = ing.unit.trim();
        const key = `${cleanName}__${cleanUnit}`;
        const prev = ingredientMap.get(key);
        const qty = Number.isFinite(ing.quantity) ? ing.quantity : 0;
        if (prev) {
          prev.quantity += qty;
        } else {
          ingredientMap.set(key, {
            name: cleanName,
            category: ing.category,
            quantity: qty,
            unit: cleanUnit,
          });
        }
      }
    }
  }

  const ingredients: PosterIngredientRow[] = [...ingredientMap.entries()]
    .sort(([, a], [, b]) => {
      const orderA = MARKET_CATEGORY_ORDER[a.category] ?? 99;
      const orderB = MARKET_CATEGORY_ORDER[b.category] ?? 99;
      if (orderA !== orderB) return orderA - orderB;
      return a.name.localeCompare(b.name, 'zh-CN');
    })
    .map(([key, val]) => ({
      key,
      name: val.name,
      category: val.category,
      quantityText: formatQuantity(val.quantity),
      unit: val.unit,
    }));

  const housePrefix = options.householdName?.trim();
  return {
    headerBadge: housePrefix ? `${housePrefix} · 家宴菜单` : '我家的菜单',
    title,
    subtitle: subtitleParts.join('  ·  '),
    totalDishes: allActiveItems.length,
    sections,
    ingredients,
    hiddenPantryCount,
    untrackedDishNames: [...untrackedSet],
  };
}
