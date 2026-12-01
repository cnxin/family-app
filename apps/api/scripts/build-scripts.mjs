import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const API_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PROJECTS = ['tsconfig.scripts.json', 'tsconfig.agent-core-test.json'];

export function buildApiScripts({ checkOnly = false } = {}) {
  const require = createRequire(join(API_ROOT, 'package.json'));
  let tsc;
  try {
    tsc = require.resolve('typescript/bin/tsc');
  } catch {
    console.error('apps/api：找不到 typescript，请先安装依赖（corepack pnpm install）。');
    process.exit(1);
  }
  const startedAt = Date.now();
  for (const project of PROJECTS) {
    const args = [tsc, '-p', project, ...(checkOnly ? ['--noEmit'] : [])];
    const result = spawnSync(process.execPath, args, {
      cwd: API_ROOT,
      stdio: 'inherit',
    });
    if (result.status !== 0) {
      throw new Error(`tsc -p ${project} 失败（退出码 ${result.status ?? 1}）`);
    }
  }
  if (!checkOnly) {
    console.log(`  ✓ API 与测试脚本预编译完成（${Date.now() - startedAt}ms）`);
  }
}

export function ensureApiScriptsBuilt() {
  if (process.env.FAMILY_SCRIPTS_BUILT === '1') return;
  buildApiScripts();
  process.env.FAMILY_SCRIPTS_BUILT = '1';
}

const invokedPath = process.argv[1] ? realpathSync(process.argv[1]) : null;
if (invokedPath && invokedPath === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    buildApiScripts({ checkOnly: process.argv.includes('--check') });
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
