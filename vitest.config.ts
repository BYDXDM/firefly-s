import path from 'path';
import { defineConfig } from 'vitest/config';

// 单测配置：jsdom 环境 + @ 路径别名（与 tsconfig 一致）
// 网络/数据库/文件系统全部在测试内 mock，不发起真实请求
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    css: false,
  },
});
