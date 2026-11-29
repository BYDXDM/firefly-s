import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import path from 'path';
import matter from 'gray-matter';
import { makeReq } from '../../../../helpers/req';

// 文件系统 mock（admin/posts 直接依赖 lib/content → fs）
vi.mock('fs', async () => {
  const { memfs } = await import('../../../../helpers/memfs');
  return { default: memfs, ...memfs };
});
vi.mock('@/lib/github', () => ({
  getGithubConfig: vi.fn(() => (process.env.GITHUB_TOKEN ? { token: 't', repo: 'test/repo', branch: 'main' } : null)),
  githubCommitFile: vi.fn(async () => undefined),
  githubDeleteFile: vi.fn(async () => undefined),
  githubListDir: vi.fn(async () => []),
  githubReadFile: vi.fn(async () => null),
}));

import { memfs } from '../../../../helpers/memfs';
// 注意：不要对路由模块用 vi.resetModules()——那会把 helpers/memfs 一起重置出第二个实例
import { GET, PUT, DELETE } from '@/app/api/admin/posts/route';

const AUTH = { 'x-admin-passkey': 'correct-passkey-123', 'x-forwarded-for': '31.1.1.1' };
const ROOT = process.cwd();

const seedPost = (slug: string, title: string, extra = '') =>
  [path.join(ROOT, 'posts', `${slug}.md`), `---\ntitle: ${JSON.stringify(title)}\ndate: "2026-03-24 10:00:00"\ntags: ["旧标签"]\n${extra}---\n\n旧正文\n`] as const;

/** app/api/admin/posts — 文章管理 CRUD（fs mock + 真实 content 层） */
describe('/api/admin/posts', () => {
  beforeEach(() => {
    memfs.reset(Object.fromEntries([seedPost('hello-world', '你好世界'), seedPost('second', '第二篇')]));
    process.env.ADMIN_PASSKEY = 'correct-passkey-123';
    delete process.env.GITHUB_TOKEN;
  });
  afterEach(() => {
    delete process.env.ADMIN_PASSKEY;
    delete process.env.GITHUB_TOKEN;
  });

  it('GET 列表：未鉴权 401；鉴权后返回 slug/title/date/tags', async () => {
    expect((await GET(makeReq('http://localhost/api/admin/posts'))).status).toBe(401);

    const res = await GET(makeReq('http://localhost/api/admin/posts', { headers: AUTH }));
    const { items } = await res.json();
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ slug: 'second', title: '第二篇' });
    expect(items[0].tags).toEqual(['旧标签']);
  });

  it('GET 单篇：返回完整 frontmatter 与正文；slug 非法 400；不存在 404', async () => {
    const ok = await GET(makeReq('http://localhost/api/admin/posts?slug=hello-world', { headers: AUTH }));
    const { post } = await ok.json();
    expect(post.title).toBe('你好世界');
    expect(post.content).toContain('旧正文');

    expect((await GET(makeReq('http://localhost/api/admin/posts?slug=..%2F..%2Fsecret', { headers: AUTH }))).status).toBe(400);
    expect((await GET(makeReq('http://localhost/api/admin/posts?slug=ghost', { headers: AUTH }))).status).toBe(404);
  });

  it('PUT 更新：新 frontmatter 转义安全（含引号的标题），正文被替换', async () => {
    const res = await PUT(makeReq('http://localhost/api/admin/posts', {
      method: 'PUT',
      body: { slug: 'hello-world', title: '新"标题"\n第二行', description: '新描述', tags: ['a', 'b'], content: '新正文' },
      headers: AUTH,
    }));
    expect(res.status).toBe(200);
    const raw = memfs.files.get(path.join(ROOT, 'posts', 'hello-world.md').replace(/\\/g, '/'))!;
    const parsed = matter(raw);
    expect(parsed.data.title).toBe('新"标题"\n第二行');
    expect(parsed.data.tags).toEqual(['a', 'b']);
    expect(parsed.content).toContain('新正文');
    expect(parsed.content).not.toContain('旧正文');
  });

  it('PUT：slug 非法 400，文章不存在 404', async () => {
    const badSlug = await PUT(makeReq('http://localhost/api/admin/posts', {
      method: 'PUT', body: { slug: '../evil', title: 't', content: 'c' }, headers: AUTH,
    }));
    expect(badSlug.status).toBe(400);

    const ghost = await PUT(makeReq('http://localhost/api/admin/posts', {
      method: 'PUT', body: { slug: 'ghost', title: 't', content: 'c' }, headers: AUTH,
    }));
    expect(ghost.status).toBe(404);
  });

  it('DELETE：删除成功；slug 非法 400；不存在 404', async () => {
    expect((await DELETE(makeReq('http://localhost/api/admin/posts?slug=..%2Fx', { headers: AUTH }))).status).toBe(400);
    expect((await DELETE(makeReq('http://localhost/api/admin/posts?slug=ghost', { headers: AUTH }))).status).toBe(404);

    const ok = await DELETE(makeReq('http://localhost/api/admin/posts?slug=second', { headers: AUTH }));
    expect(ok.status).toBe(200);
    expect(memfs.existsSync(path.join(ROOT, 'posts', 'second.md'))).toBe(false);
  });
});
