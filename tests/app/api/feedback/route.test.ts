import { describe, it, expect, beforeEach, vi } from 'vitest';
import { makeReq } from '../../../helpers/req';

// 依赖 mock：建议箱数据层与鉴权
const { feedbackMocks, authMocks } = vi.hoisted(() => ({
  feedbackMocks: {
    saveFeedback: vi.fn(),
    getFeedbackList: vi.fn(),
    deleteFeedback: vi.fn(),
  },
  authMocks: {
    isAuthorized: vi.fn(),
    unauthorizedResponse: vi.fn(() => new Response('无权访问管理后台', { status: 401 })),
  },
}));
vi.mock('@/lib/feedback', () => ({
  saveFeedback: feedbackMocks.saveFeedback,
  getFeedbackList: feedbackMocks.getFeedbackList,
  deleteFeedback: feedbackMocks.deleteFeedback,
  FEEDBACK_TYPES: ['suggestion', 'bug', 'other'],
}));
vi.mock('@/lib/adminAuth', () => ({
  isAuthorized: authMocks.isAuthorized,
  unauthorizedResponse: authMocks.unauthorizedResponse,
}));

import { POST, GET, DELETE } from '@/app/api/feedback/route';

/** app/api/feedback — 建议箱路由（数据层/鉴权 mock，验证限流与参数校验） */
describe('POST /api/feedback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    feedbackMocks.saveFeedback.mockResolvedValue('123-abc');
  });

  function post(body: unknown, ip = '1.2.3.4') {
    return POST(makeReq('http://localhost/api/feedback', { method: 'POST', body, headers: { 'x-forwarded-for': ip } }));
  }

  it('合法提交返回 ok 与 id', async () => {
    const res = await post({ nickname: '游客', contact: '', type: 'suggestion', content: '希望支持暗色模式' });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({ ok: true, id: '123-abc' });
    expect(feedbackMocks.saveFeedback).toHaveBeenCalledWith({
      nickname: '游客', contact: '', type: 'suggestion', content: '希望支持暗色模式',
    });
  });

  it('内容少于 2 字返回 400；type 非法归为 other；字段超长被截断', async () => {
    const res = await post({ content: '短' });
    expect(res.status).toBe(400);

    const res2 = await post({ content: '正常内容', type: 'hack-type', nickname: 'x'.repeat(100) });
    expect(feedbackMocks.saveFeedback).toHaveBeenCalledWith({ nickname: 'x'.repeat(20), contact: '', type: 'other', content: '正常内容' });
    expect((await res2.json()).ok).toBe(true);
  });

  it('JSON 解析失败 / 非对象 body 返回 400', async () => {
    const res = await POST(makeReq('http://localhost/api/feedback', {
      method: 'POST', body: 'not-json{', headers: { 'x-forwarded-for': '9.9.9.9' },
    }));
    expect(res.status).toBe(400);
  });

  it('同 IP 第 4 条触发限流 429（10 分钟 3 条）', async () => {
    const body = { content: '第一条建议，内容够长' };
    expect((await post(body, '7.7.7.7')).status).toBe(200);
    expect((await post(body, '7.7.7.7')).status).toBe(200);
    expect((await post(body, '7.7.7.7')).status).toBe(200);
    const limited = await post(body, '7.7.7.7');
    expect(limited.status).toBe(429);

    // 换 IP 不受影响
    expect((await post(body, '5.6.7.8')).status).toBe(200);
  });

  it('数据层抛 EROFS（只读文件系统）返回友好提示', async () => {
    feedbackMocks.saveFeedback.mockRejectedValue(Object.assign(new Error('read-only'), { code: 'EROFS' }));
    const res = await post({ content: '正常内容，长度足够' }, '8.8.8.8');
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).toContain('GITHUB_TOKEN');
  });
});

describe('GET / DELETE /api/feedback（管理端）', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('未鉴权返回 401', async () => {
    authMocks.isAuthorized.mockReturnValue(false);
    expect((await GET(makeReq('http://localhost/api/feedback'))).status).toBe(401);
    expect((await DELETE(makeReq('http://localhost/api/feedback?id=x'))).status).toBe(401);
  });

  it('鉴权后返回列表', async () => {
    authMocks.isAuthorized.mockReturnValue(true);
    feedbackMocks.getFeedbackList.mockResolvedValue([{ id: 'a', nickname: 'x', contact: '', type: 'bug', date: '2026', content: 'c' }]);
    const res = await GET(makeReq('http://localhost/api/feedback', { headers: { 'x-admin-passkey': 'k' } }));
    expect(res.status).toBe(200);
    expect((await res.json()).items).toHaveLength(1);
  });

  it('DELETE 成功返回 ok:true，id 无效/删除失败返回 400', async () => {
    authMocks.isAuthorized.mockReturnValue(true);
    feedbackMocks.deleteFeedback.mockResolvedValue(true);
    expect((await DELETE(makeReq('http://localhost/api/feedback?id=good-id'))).status).toBe(200);

    feedbackMocks.deleteFeedback.mockResolvedValue(false);
    const res = await DELETE(makeReq('http://localhost/api/feedback?id=bad%2Fid'));
    expect(res.status).toBe(400);
  });
});
