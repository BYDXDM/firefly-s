import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import path from 'path';

// 文件系统 mock：内存文件表
vi.mock('fs', async () => {
  const { memfs } = await import('../helpers/memfs');
  return { default: memfs, ...memfs };
});

// GitHub 层 mock：记录调用，绝不发真实请求
const { githubMocks } = vi.hoisted(() => ({
  githubMocks: {
    commitFile: vi.fn<(cfg: unknown, repoPath: string, content: string, message: string) => Promise<void>>(async () => undefined),
    deleteFile: vi.fn<(cfg: unknown, repoPath: string, message: string) => Promise<void>>(async () => undefined),
    listDir: vi.fn<(cfg: unknown, dir: string) => Promise<{ name: string; path: string }[]>>(async () => []),
    readFile: vi.fn<(cfg: unknown, repoPath: string) => Promise<string | null>>(async () => null),
  },
}));
vi.mock('@/lib/github', () => ({
  getGithubConfig: vi.fn(() => {
    if (!process.env.GITHUB_TOKEN) return null;
    return { token: process.env.GITHUB_TOKEN, repo: 'test/repo', branch: 'main' };
  }),
  githubCommitFile: githubMocks.commitFile,
  githubDeleteFile: githubMocks.deleteFile,
  githubListDir: githubMocks.listDir,
  githubReadFile: githubMocks.readFile,
}));

import { memfs } from '../helpers/memfs';

const FEEDBACK_DIR = path.join(process.cwd(), 'feedback');

/** lib/feedback — 建议箱存取（fs / github 均已 mock） */
describe('saveFeedback + getFeedbackList（本地模式 round-trip）', () => {
  beforeEach(() => {
    memfs.reset();
    delete process.env.GITHUB_TOKEN;
  });
  afterEach(() => {
    delete process.env.GITHUB_TOKEN;
  });

  it('写入的文件能被 getFeedbackList 完整读回', async () => {
    const { saveFeedback, getFeedbackList } = await import('@/lib/feedback');
    const id = await saveFeedback({ nickname: '小明', contact: 'qq:12345', type: 'suggestion', content: '希望加个夜间模式' });
    expect(id).toMatch(/^[A-Za-z0-9-]+$/);

    const items = await getFeedbackList();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id, nickname: '小明', contact: 'qq:12345', type: 'suggestion', content: '希望加个夜间模式' });
    expect(items[0].date).toBeTruthy();
  });

  it('frontmatter 特殊字符被转义，多行昵称 / 行首 --- 不会破坏解析', async () => {
    const { saveFeedback, getFeedbackList } = await import('@/lib/feedback');
    await saveFeedback({ nickname: '第一行\n第二行', contact: 'a\nb', type: 'bug', content: '内容\n---\n分隔线' });

    const [item] = await getFeedbackList();
    expect(item?.nickname).toBe('第一行 第二行');
    expect(item?.contact).toBe('a b');
    expect(item?.content).toBe('内容\n---\n分隔线');
  });

  it('字段为空时使用兜底值（匿名 / other / 1970-01-01）', async () => {
    const { saveFeedback, getFeedbackList } = await import('@/lib/feedback');
    const id = await saveFeedback({ nickname: '', contact: '', type: '', content: '只有内容' });
    const [item] = await getFeedbackList();
    expect(item?.nickname).toBe('匿名');
    expect(item?.type).toBe('other');
    expect(item?.date).toBeTruthy();
    expect(item?.id).toBe(id);
  });

  it('多条建议按日期倒序排列', async () => {
    const { saveFeedback, getFeedbackList } = await import('@/lib/feedback');
    const first = await saveFeedback({ nickname: 'A', contact: '', type: 'other', content: '第一条' });
    // 保证 id（时间戳）与 date 都不同
    await new Promise((r) => setTimeout(r, 5));
    const second = await saveFeedback({ nickname: 'B', contact: '', type: 'other', content: '第二条' });

    const items = await getFeedbackList();
    expect(items.map((i) => i.id)).toEqual([second, first]);
  });
});

describe('saveFeedback（GitHub 模式）', () => {
  beforeEach(() => {
    memfs.reset();
    process.env.GITHUB_TOKEN = 'test-token';
    githubMocks.commitFile.mockReset().mockResolvedValue(undefined);
    githubMocks.listDir.mockReset().mockResolvedValue([]);
  });
  afterEach(() => {
    delete process.env.GITHUB_TOKEN;
  });

  it('配置 GITHUB_TOKEN 时提交到仓库而不写本地文件', async () => {
    const { saveFeedback, getFeedbackList } = await import('@/lib/feedback');
    const id = await saveFeedback({ nickname: '游客', contact: '', type: 'bug', content: '页面白屏' });

    expect(githubMocks.commitFile).toHaveBeenCalledTimes(1);
    const [, repoPath, content, message] = githubMocks.commitFile.mock.calls[0];
    expect(repoPath).toBe(`feedback/${id}.md`);
    expect(content).toContain('nickname: 游客');
    expect(message).toContain('bug');
    // 本地目录不应被写入
    expect(memfs.existsSync(FEEDBACK_DIR)).toBe(false);

    // getFeedbackList 走 GitHub：listDir + readFile
    githubMocks.listDir.mockResolvedValue([{ name: `${id}.md`, path: `feedback/${id}.md` }]);
    githubMocks.readFile.mockResolvedValue(
      `---\nid: ${id}\nnickname: 游客\ncontact: \ntype: bug\ndate: 2026-05-01T00:00:00.000Z\n---\n\n页面白屏\n`,
    );
    const items = await getFeedbackList();
    expect(items).toHaveLength(1);
    expect(items[0].content).toBe('页面白屏');
  });
});

describe('deleteFeedback', () => {
  beforeEach(() => {
    memfs.reset();
    delete process.env.GITHUB_TOKEN;
  });

  it('合法 id 删除本地文件，返回 true', async () => {
    const { deleteFeedback } = await import('@/lib/feedback');
    memfs.reset({ [path.join(FEEDBACK_DIR, '123-abc.md')]: '---\nid: 123-abc\n---\n\nhi\n' });
    expect(await deleteFeedback('123-abc')).toBe(true);
    expect(memfs.existsSync(path.join(FEEDBACK_DIR, '123-abc.md'))).toBe(false);
  });

  it('拒绝含路径穿越 / 非法字符的 id', async () => {
    const { deleteFeedback } = await import('@/lib/feedback');
    expect(await deleteFeedback('../../siteConfig.ts')).toBe(false);
    expect(await deleteFeedback('a/b')).toBe(false);
    expect(await deleteFeedback('..')).toBe(false);
    expect(await deleteFeedback('')).toBe(false);
  });

  it('GitHub 模式删除失败（文件不存在）返回 false 而非抛异常', async () => {
    process.env.GITHUB_TOKEN = 'test-token';
    githubMocks.deleteFile.mockReset().mockRejectedValue(new Error('仓库中找不到该文件'));
    const { deleteFeedback } = await import('@/lib/feedback');
    expect(await deleteFeedback('ghost-id')).toBe(false);
    delete process.env.GITHUB_TOKEN;
  });
});
