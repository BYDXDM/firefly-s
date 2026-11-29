import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { isAuthRequired, safeEqual, isAuthorized, unauthorizedResponse } from '@/lib/adminAuth';

/** lib/adminAuth — 密钥比较与请求鉴权（纯逻辑，无外部依赖） */
describe('safeEqual', () => {
  it('相同字符串返回 true', () => {
    expect(safeEqual('pass-key-123', 'pass-key-123')).toBe(true);
  });

  it('不同内容返回 false', () => {
    expect(safeEqual('pass-key-123', 'pass-key-124')).toBe(false);
  });

  it('长度不同返回 false（且不抛异常）', () => {
    expect(safeEqual('short', 'a-much-longer-passkey')).toBe(false);
    expect(safeEqual('', 'x')).toBe(false);
  });

  it('空串对空串返回 true', () => {
    expect(safeEqual('', '')).toBe(true);
  });
});

describe('isAuthRequired / isAuthorized', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    delete process.env.ADMIN_PASSKEY;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    delete process.env.ADMIN_PASSKEY;
  });

  it('未设置 ADMIN_PASSKEY 时放行（isAuthRequired=false）', () => {
    expect(isAuthRequired()).toBe(false);
    const req = new Request('https://x.dev/admin', { headers: {} });
    expect(isAuthorized(req)).toBe(true);
  });

  it('设置了密钥：正确的 X-Admin-Passkey 头通过校验', () => {
    process.env.ADMIN_PASSKEY = 'correct-passkey';
    expect(isAuthRequired()).toBe(true);
    const req = new Request('https://x.dev/admin', { headers: { 'X-Admin-Passkey': 'correct-passkey' } });
    expect(isAuthorized(req)).toBe(true);
  });

  it('设置了密钥：错误头 / 缺失头都被拒绝', () => {
    process.env.ADMIN_PASSKEY = 'correct-passkey';
    const wrong = new Request('https://x.dev/admin', { headers: { 'X-Admin-Passkey': 'wrong' } });
    const missing = new Request('https://x.dev/admin');
    expect(isAuthorized(wrong)).toBe(false);
    expect(isAuthorized(missing)).toBe(false);
  });

  it('unauthorizedResponse 返回 401', () => {
    expect(unauthorizedResponse().status).toBe(401);
  });
});
