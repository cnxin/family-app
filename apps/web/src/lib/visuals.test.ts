import { describe, expect, it } from 'vitest';
import {
  AVATAR_PRESETS,
  DISH_CATEGORY_ART,
  EMPTY_SCENE_ART,
  avatarPresetFor,
  avatarText,
  dishArtFor,
  emptySceneForEmoji,
} from './visuals';

describe('visuals registry', () => {
  it('覆盖全部五个菜品分类兜底图', () => {
    for (const category of ['荤菜', '素菜', '汤', '主食', '甜品']) {
      expect(DISH_CATEGORY_ART[category]).toBeTruthy();
      expect(dishArtFor(category)).toBe(DISH_CATEGORY_ART[category]);
    }
    expect(dishArtFor('未知分类')).toBeUndefined();
  });

  it('空状态 emoji 映射到已存在的六套绘本场景', () => {
    expect(emptySceneForEmoji('✅')).toBe('tasks');
    expect(emptySceneForEmoji('🍳')).toBe('kitchen');
    expect(emptySceneForEmoji('📦')).toBe('basket');
    expect(emptySceneForEmoji('🧳')).toBe('travel');
    expect(emptySceneForEmoji('🧾')).toBe('ledger');
    expect(emptySceneForEmoji('🏡')).toBe('home');
    expect(emptySceneForEmoji('✨')).toBe('home');
    for (const scene of Object.keys(EMPTY_SCENE_ART) as Array<keyof typeof EMPTY_SCENE_ART>) {
      expect(EMPTY_SCENE_ART[scene]).toBeTruthy();
    }
  });

  it('家庭头像预设键符合 16 字符契约且纯文本场景可自然回退 emoji', () => {
    expect(AVATAR_PRESETS).toHaveLength(8);
    for (const preset of AVATAR_PRESETS) {
      expect(preset.token.length).toBeLessThanOrEqual(16);
      expect(avatarPresetFor(preset.token)).toEqual(preset);
      expect(avatarText(preset.token)).toBe(preset.fallbackEmoji);
    }
    expect(avatarPresetFor('👨🏻')).toBeUndefined();
    expect(avatarText('👨🏻')).toBe('👨🏻');
    expect(avatarText('')).toBe('');
  });
});
