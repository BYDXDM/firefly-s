import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import path from 'path';
import matter from 'gray-matter';
import { makeReq } from '../../../../helpers/req';

// 文件系统 mock
vi.mock('fs', async () => {
  const { memfs } = await import('../../../../helpers/memfs');
  return { default: memfs, ...memfs };
});
// GitHub mock：记录提交调用
const { githubMocks } = vi.hoisted(() => ({
  githubMocks: {
    commitFile: vi.fn<(cfg: unknown, repoPath: string, content: string, message: string, isBase64?: boolean) => Promise<void>>(async () => undefined),
    deleteFile: vi.fn<(cfg: unknown, repoPath: string, message: string) => Promise<void>>(async () => undefined),
    listDir: vi.fn<(cfg: unknown, dir: string) => Promise<{ name: string; path: string }[]>>(async () => []),
    readFile: vi.fn<(cfg: unknown, repoPath: string) => Promise<string | null>>(async () => null),
  },
}));
vi.mock('@/lib/github', () => ({
  getGithubConfig: vi.fn(() => (process.env.GITHUB_TOKEN ? { token: 't', repo: 'test/repo', branch: 'main' } : null)),
  githubCommitFile: githubMocks.commitFile,
  githubDeleteFile: githubMocks.deleteFile,
  githubListDir: githubMocks.listDir,
  githubReadFile: githubMocks.readFile,
}));

import { memfs } from '../../../../helpers/memfs';

const AUTH = { 'x-admin-passkey': 'correct-passkey-123', 'x-forwarded-for': '21.1.1.1' };
const ROOT = process.cwd();

import { POST } from '@/app/api/admin/publish/route';

/** app/api/admin/publish — 发布接口（fs/github mock；重点验证 frontmatter 转义与同名防覆盖） */
describe('POST /api/admin/publish', () => {
  beforeEach(() => {
    memfs.reset();
    vi.clearAllMocks();
    process.env.ADMIN_PASSKEY = 'correct-passkey-123';
    delete process.env.GITHUB_TOKEN;
  });
  afterEach(() => {
    delete process.env.ADMIN_PASSKEY;
    delete process.env.GITHUB_TOKEN;
  });

  it('未鉴权返回 401', async () => {
    const res = await POST(makeReq('http://localhost/api/admin/publish', { method: 'POST', body: { type: 'post', content: 'x' } }));
    expect(res.status).toBe(401);
  });

  it('缺类型/缺内容返回 400，类型非法返回 400', async () => {
    expect((await POST(makeReq('http://localhost/api/admin/publish', { method: 'POST', body: { type: 'post' }, headers: AUTH }))).status).toBe(400);
    expect((await POST(makeReq('http://localhost/api/admin/publish', { method: 'POST', body: { type: 'nope', content: 'x' }, headers: AUTH }))).status).toBe(400);
  });

  it('发布文章：本地写入 posts/<slug>.md，标题含引号/换行也能被 gray-matter 正常解析', async () => {
    const evilTitle = '带"引号"和\n换行: 以及#井号的标题';
    const res = await POST(makeReq('http://localhost/api/admin/publish', {
      method: 'POST',
      body: { type: 'post', title: evilTitle, description: '描述', tags: 'a, b', content: '# 正文\n内容', location: '', mood: '', cover: '' },
      headers: AUTH,
    }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.mode).toBe('local');

    const raw = memfs.files.get(path.join(ROOT, 'posts', data.fileName).replace(/\\/g, '/'));
    expect(raw).toBeTruthy();
    // frontmatter 必须仍然可解析（坏标题曾让全站构建失败）
    const parsed = matter(raw!);
    expect(parsed.data.title).toBe(evilTitle);
    expect(parsed.data.tags).toEqual(['a', 'b']);
    expect(parsed.content).toContain('内容');
  });

  it('发布文章/杂谈写入的 date 是严格 ISO 8601（Safari 可解析，P3-3）', async () => {
    for (const type of ['post', 'chatter']) {
      const res = await POST(makeReq('http://localhost/api/admin/publish', {
        method: 'POST',
        body: { type, title: `日期格式-${type}`, content: '正文' },
        headers: AUTH,
      }));
      const data = await res.json();
      const parsed = matter(memfs.files.get(path.join(ROOT, type === 'post' ? 'posts' : 'chatters', data.fileName).replace(/\\/g, '/'))!);
      const date = String(parsed.data.date);
      // 不得再写空格分隔的 "YYYY-MM-DD HH:mm:ss"（Safari 解析为 Invalid Date）
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
      expect(isNaN(new Date(date).getTime())).toBe(false);
    }
  });

  it('同名文章不静默覆盖：追加 -2 序号', async () => {
    const body = { type: 'post', title: '我的博客', content: '正文' };
    const first = await (await POST(makeReq('http://localhost/api/admin/publish', { method: 'POST', body, headers: AUTH }))).json();
    const second = await (await POST(makeReq('http://localhost/api/admin/publish', { method: 'POST', body, headers: AUTH }))).json();
    expect(first.fileName).toBe('我的博客.md');
    expect(second.fileName).toBe('我的博客-2.md');
    expect(memfs.files.get(path.join(ROOT, 'posts', '我的博客-2.md').replace(/\\/g, '/'))).toContain('正文');
  });

  it('发布说说：moment-<时间戳>.md 含 images 列表', async () => {
    const res = await POST(makeReq('http://localhost/api/admin/publish', {
      method: 'POST',
      body: { type: 'moment', content: '今天天气好', location: '南昌', images: ['/a.jpg', '/b.jpg'] },
      headers: AUTH,
    }));
    const data = await res.json();
    expect(data.fileName).toMatch(/^moment-\d+\.md$/);
    const parsed = matter(memfs.files.get(path.join(ROOT, 'moments', data.fileName).replace(/\\/g, '/'))!);
    expect(parsed.data.images).toEqual(['/a.jpg', '/b.jpg']);
    expect(parsed.data.location).toBe('南昌');
  });

  it('GitHub 模式：提交到仓库并沿用防覆盖文件名，不写本地', async () => {
    process.env.GITHUB_TOKEN = 'test-token';
    githubMocks.listDir.mockResolvedValue([{ name: '重复.md', path: 'posts/重复.md' }]);
    const res = await POST(makeReq('http://localhost/api/admin/publish', {
      method: 'POST', body: { type: 'post', title: '重复', content: '正文' }, headers: AUTH,
    }));
    const data = await res.json();
    expect(data.mode).toBe('github');
    expect(data.fileName).toBe('重复-2.md');
    expect(githubMocks.commitFile).toHaveBeenCalledWith(
      expect.objectContaining({ repo: 'test/repo' }),
      'posts/重复-2.md',
      expect.stringContaining('正文'),
      expect.stringContaining('发布'),
    );
    expect(memfs.files.size).toBe(0);
  });
});
