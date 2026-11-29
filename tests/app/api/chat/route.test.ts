import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeReq } from '../../../helpers/req';

// Gemini SDK mock：类在模块加载时实例化，用 vi.hoisted 共享 generateContent mock
const { generateContentMock } = vi.hoisted(() => ({ generateContentMock: vi.fn() }));
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent: generateContentMock };
    constructor(_opts: unknown) { /* 记录不到也无所谓 */ }
  },
}));

/** 动态加载路由模块：GEMINI_API_KEY 与限流表随模块重新求值 */
async function loadRoute() {
  vi.resetModules();
  return import('@/app/api/chat/route');
}

/** app/api/chat — AI 猫娘聊天接口（SDK mock，验证限流/限长/错误脱敏） */
describe('POST /api/chat', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    process.env.GEMINI_API_KEY = 'test-key';
    generateContentMock.mockReset().mockResolvedValue({ text: '汪！' });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    delete process.env.GEMINI_API_KEY;
  });

  it('正常消息返回 Gemini 回复', async () => {
    const { POST } = await loadRoute();
    const res = await POST(makeReq('http://localhost/api/chat', {
      method: 'POST', body: { message: '爱丽丝在吗' }, headers: { 'x-forwarded-for': '1.1.1.1' },
    }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reply: '汪！' });
    expect(generateContentMock).toHaveBeenCalledTimes(1);
    expect(generateContentMock.mock.calls[0][0].contents).toBe('爱丽丝在吗');
  });

  it('空消息返回 400', async () => {
    const { POST } = await loadRoute();
    const res = await POST(makeReq('http://localhost/api/chat', {
      method: 'POST', body: { message: '   ' }, headers: { 'x-forwarded-for': '2.2.2.2' },
    }));
    expect(res.status).toBe(400);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it('超过 500 字的消息返回 400，不透传给付费 API', async () => {
    const { POST } = await loadRoute();
    const res = await POST(makeReq('http://localhost/api/chat', {
      method: 'POST', body: { message: '长'.repeat(501) }, headers: { 'x-forwarded-for': '3.3.3.3' },
    }));
    expect(res.status).toBe(400);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it('同 IP 第 11 次触发限流 429', async () => {
    const { POST } = await loadRoute();
    const send = () => POST(makeReq('http://localhost/api/chat', {
      method: 'POST', body: { message: 'hi' }, headers: { 'x-forwarded-for': '4.4.4.4' },
    }));
    for (let i = 0; i < 10; i += 1) {
      expect((await send()).status).toBe(200);
    }
    expect((await send()).status).toBe(429);
  });

  it('未配置 GEMINI_API_KEY 返回 500', async () => {
    delete process.env.GEMINI_API_KEY;
    const { POST } = await loadRoute();
    const res = await POST(makeReq('http://localhost/api/chat', {
      method: 'POST', body: { message: 'hi' }, headers: { 'x-forwarded-for': '5.5.5.5' },
    }));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toContain('API Key');
  });

  it('上游异常时对客户端只返回通用文案（不泄漏 error.message）', async () => {
    const { POST } = await loadRoute();
    generateContentMock.mockRejectedValue(new Error('SECRET-INTERNAL-DETAIL'));
    const res = await POST(makeReq('http://localhost/api/chat', {
      method: 'POST', body: { message: 'hi' }, headers: { 'x-forwarded-for': '6.6.6.6' },
    }));
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).not.toContain('SECRET-INTERNAL-DETAIL');
    expect(data.error).toContain('爱丽丝');
  });

  it('模型无文本时返回兜底台词', async () => {
    const { POST } = await loadRoute();
    generateContentMock.mockResolvedValue({ text: '' });
    const res = await POST(makeReq('http://localhost/api/chat', {
      method: 'POST', body: { message: 'hi' }, headers: { 'x-forwarded-for': '7.7.7.7' },
    }));
    const data = await res.json();
    expect(data.reply).toContain('爱丽丝');
  });
});
