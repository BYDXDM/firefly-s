import { vi } from 'vitest';

/**
 * 极简内存文件系统（mock 'fs' 用）：
 * - 键统一把反斜杠归一化为 '/'，因此 Windows 下 path.join 产生的路径也能命中
 * - 目录存在性由"其下是否有文件"推导，无需单独维护目录表
 * - 单例：vi.mock('fs', ...) 的工厂里直接引用本模块导出的 memfs，
 *   测试内用 memfs.reset({...}) 重置内容
 */
function norm(p: unknown): string {
  return String(p).replace(/\\/g, '/');
}

const files = new Map<string, string>();

function isDir(p: string): boolean {
  const n = norm(p).replace(/\/+$/, '');
  if (files.has(n)) return false;
  const prefix = n + '/';
  for (const key of files.keys()) {
    if (key.startsWith(prefix)) return true;
  }
  return false;
}

function notFound(p: unknown): NodeJS.ErrnoException {
  const e = new Error(`ENOENT: no such file or directory, ${norm(p)}`) as NodeJS.ErrnoException;
  e.code = 'ENOENT';
  return e;
}

export const memfs = {
  files,
  reset(initial: Record<string, string> = {}) {
    files.clear();
    for (const [k, v] of Object.entries(initial)) files.set(norm(k), v);
  },
  existsSync: vi.fn((p: unknown) => files.has(norm(p)) || isDir(String(p))),
  readdirSync: vi.fn((p: unknown) => {
    const n = norm(p).replace(/\/+$/, '');
    const prefix = n + '/';
    const names = new Set<string>();
    for (const key of files.keys()) {
      if (key.startsWith(prefix)) {
        const rest = key.slice(prefix.length);
        if (rest) names.add(rest.split('/')[0]);
      }
    }
    if (names.size === 0) throw notFound(p);
    return [...names];
  }),
  readFileSync: vi.fn((p: unknown) => {
    const v = files.get(norm(p));
    if (v === undefined) throw notFound(p);
    return v;
  }),
  writeFileSync: vi.fn((p: unknown, data: unknown) => {
    files.set(norm(p), String(data));
  }),
  mkdirSync: vi.fn(() => undefined),
  unlinkSync: vi.fn((p: unknown) => {
    if (!files.delete(norm(p))) throw notFound(p);
  }),
};
