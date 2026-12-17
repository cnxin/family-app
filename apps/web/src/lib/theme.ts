const KEY = 'family-app.theme';
export type ThemeMode = 'light' | 'dark';

export function readTheme(): ThemeMode {
  try {
    return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/** 默认永远是清风浅色；深色是手动选的，不跟随系统。同时同步 PWA/Safari 顶部状态栏色。 */
export function applyTheme(mode: ThemeMode) {
  document.documentElement.dataset.theme = mode;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = mode === 'dark' ? '#10141A' : '#EFF5F5';
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    /* 隐私模式记不住，本次会话仍然生效 */
  }
}
