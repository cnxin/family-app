import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

// 开发期把 /api 转给本机跑着的那套（Caddy 会把 /api 前缀剥掉再转给 NestJS）。
// 换后端地址改 FAMILY_API_ORIGIN 即可，不用改代码。
const apiOrigin = process.env.FAMILY_API_ORIGIN ?? 'http://localhost:8088';
// 直连 NestJS（比如 Playwright 起的隔离 API）时没有 Caddy 帮忙剥 /api 前缀，自己剥。
const stripPrefix = process.env.FAMILY_API_STRIP_PREFIX === '1';

export default defineConfig({
  plugins: [react(), tailwind()],
  // shared 同时出 CJS（API 用）和 ESM（dist/esm，生产构建经 module 字段取用）；开发服务器照旧预打包。
  optimizeDeps: { include: ["@family/shared", "@family/api-client"] },
  build: {
    // 页面按路由懒加载后（App.tsx），把 React、路由、查询库、zod 这些长期不变的第三方库单独切成 vendor 块：
    // 发版只换业务代码的哈希，vendor 的文件名不变，浏览器直接用缓存。
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor', test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|@tanstack|zod)[\\/]/ },
          ],
        },
      },
    },
  },
  server: {
    port: 5180,
    host: true,
    // 隔离跑 Playwright 时源码不变，关掉文件监听免得 macOS iCloud / 截图落盘触发整站 HMR 或重启
    watch: process.env.E2E_ISOLATED === '1' ? null : undefined,
    // Playwright 的「不安全上下文」冒烟用 insecure.test 访问（见 playwright.config.ts、教训 49）；Vite 默认拦陌生 Host
    allowedHosts: ['insecure.test'],
    proxy: {
      '/api': {
        target: apiOrigin,
        changeOrigin: true,
        ...(stripPrefix ? { rewrite: (path: string) => path.replace(/^\/api/, '') } : {}),
      },
      '/uploads': {
        target: apiOrigin,
        changeOrigin: true,
      },
    },
  },
});
