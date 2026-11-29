import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

import '@testing-library/jest-dom/vitest';

// 每个用例后卸载组件，避免 DOM 残留互相干扰
afterEach(() => {
  cleanup();
});
