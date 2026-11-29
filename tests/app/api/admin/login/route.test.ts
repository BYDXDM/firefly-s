import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeReq } from '../../../../helpers/req';

import { POST, GET } from '@/app/api/admin/login/route';

/** app/api/admin/login — 登录与会话校验（真实 adminAuth + env 密钥；验证限流与比对） */
describe('/api/admin/login', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    process.env.ADMIN_PASSKEY = 'correct-passkey-123';
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    delete process.env.ADMIN_PASSKEY;
  });

  describe('POST 登录', () => {
    it('正确密钥返回 ok:true', async () => {
      const res = await POST(makeReq('http://localhost/api/admin/login', {
        method: 'POST', body: { passkey: 'correct-passkey-123' }, headers: { 'x-forwarded-for': '11.1.1.1' },
      }));
      expect(res.status).toBe(200);
      expect((await res.json()).ok).toBe(true);
    });

    it('错误密钥返回 401，缺失/非字符串按空串处理', async () => {
      const wrong = await POST(makeReq('http://localhost/api/admin/login', {
        method: 'POST', body: { passkey: 'wrong' }, headers: { 'x-forwarded-for': '11.2.2.2' },
      }));
      expect(wrong.status).toBe(401);

      const missing = await POST(makeReq('http://localhost/api/admin/login', {
        method: 'POST', body: {}, headers: { 'x-forwarded-for': '11.3.3.3' },
      }));
      expect(missing.status).toBe(401);
    });

    it('JSON 解析失败返回 400', async () => {
      const res = await POST(makeReq('http://localhost/api/admin/login', {
        method: 'POST', body: '{{{', headers: { 'x-forwarded-for': '11.4.4.4' },
      }));
      expect(res.status).toBe(400);
    });

    it('同 IP 超过 10 次触发限流 429（5 分钟窗口）', async () => {
      const send = (passkey: string, ip: string) => POST(makeReq('http://localhost/api/admin/login', {
        method: 'POST', body: { passkey }, headers: { 'x-forwarded-for': ip },
      }));
      for (let i = 0; i < 10; i += 1) {
        await send('wrong', '11.5.5.5'); // 全错，消耗尝试次数
      }
      const limited = await send('wrong', '11.5.5.5');
      expect(limited.status).toBe(429);

      // 正确密钥也会被限流拦截（防爆破语义，而非“试对了就放行”）
      const blockedEvenIfCorrect = await send('correct-passkey-123', '11.5.5.5');
      expect(blockedEvenIfCorrect.status).toBe(429);
    });
  });

  describe('GET 会话校验', () => {
    it('正确/错误的 X-Admin-Passkey 头分别返回 authenticated true/false', async () => {
      const ok = await GET(makeReq('http://localhost/api/admin/login', {
        headers: { 'x-admin-passkey': 'correct-passkey-123', 'x-forwarded-for': '12.1.1.1' },
      }));
      expect((await ok.json()).authenticated).toBe(true);

      const bad = await GET(makeReq('http://localhost/api/admin/login', {
        headers: { 'x-admin-passkey': 'nope', 'x-forwarded-for': '12.2.2.2' },
      }));
      expect((await bad.json()).authenticated).toBe(false);
    });

    it('GET 同样受限流保护（10 次/5 分钟），不再是无鉴权暴力猜解通道', async () => {
      const probe = (ip: string, key = 'guess') => GET(makeReq('http://localhost/api/admin/login', {
        headers: { 'x-admin-passkey': key, 'x-forwarded-for': ip },
      }));
      for (let i = 0; i < 10; i += 1) {
        const res = await probe('12.3.3.3');
        expect(res.status).not.toBe(429);
      }
      const limited = await probe('12.3.3.3');
      expect(limited.status).toBe(429);
      expect((await limited.json()).authenticated).toBe(false);
    });

    it('未配置 ADMIN_PASSKEY 时 GET 放行且 authRequired=false，不限流', async () => {
      delete process.env.ADMIN_PASSKEY;
      const res = await GET(makeReq('http://localhost/api/admin/login', { headers: { 'x-forwarded-for': '12.4.4.4' } }));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ authenticated: true, authRequired: false });
    });
  });
});
