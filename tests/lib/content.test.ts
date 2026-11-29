import { describe, it, expect, beforeEach, vi } from 'vitest';
import path from 'path';

// 文件系统 mock：内存文件表，见 tests/helpers/memfs.ts
vi.mock('fs', async () => {
  const { memfs } = await import('../helpers/memfs');
  return { default: memfs, ...memfs };
});

import { memfs } from '../helpers/memfs';

// CONTENT_ROOT 在模块加载时取 process.cwd()，这里用绝对路径拼出与运行时一致的键
const ROOT = process.cwd();
const post = (name: string, raw: string) => [path.join(ROOT, 'posts', name), raw] as const;
const chatter = (name: string, raw: string) => [path.join(ROOT, 'chatters', name), raw] as const;
const moment = (name: string, raw: string) => [path.join(ROOT, 'moments', name), raw] as const;

const md = (frontmatter: string, body: string) => `---\n${frontmatter}\n---\n\n${body}\n`;

beforeEach(() => {
  memfs.reset();
});

/** lib/content — 内容层唯一入口（fs 已 mock） */
describe('lib/content getSortedPosts', () => {
  it('空格分隔日期（历史格式）与 T 分隔 ISO 日期混排仍按时间正确倒序（Safari 兼容，P3-3）', () => {
    memfs.reset(Object.fromEntries([
      post('a-old.md', md('title: 空格早\ndate: "2026-03-24 08:00:00"', '内容A')),
      post('b-mid.md', md('title: ISO 中\ndate: "2026-03-24T12:00:00"', '内容B')),
      post('c-new.md', md('title: 空格晚\ndate: "2026-03-25 09:00:00"', '内容C')),
      post('d-bad.md', md('title: 坏日期\ndate: "2026.3.24"', '内容D')),
    ]));
    return import('@/lib/content').then(({ getSortedPosts }) => {
      expect(getSortedPosts().map((p) => p.title)).toEqual(['空格晚', 'ISO 中', '空格早', '坏日期']);
    });
  });
  it('按日期倒序排序，同日按 slug 倒序', () => {
    memfs.reset(Object.fromEntries([
      post('a-first.md', md('title: 旧文\ndate: "2026-03-24 10:00:00"', '内容A')),
      post('b-second.md', md('title: 新文\ndate: "2026-03-25 09:00:00"', '内容B')),
      post('c-third.md', md('title: 同日晚\ndate: "2026-03-24 18:00:00"', '内容C')),
      post('d-fourth.md', md('title: 同日早\ndate: "2026-03-24 08:00:00"', '内容D')),
    ]));
    // 延迟 import，保证 mock 先就位
    return import('@/lib/content').then(({ getSortedPosts }) => {
      expect(getSortedPosts().map((p) => p.title)).toEqual(['新文', '同日晚', '旧文', '同日早']);
    });
  });

  it('frontmatter 缺失字段时使用兜底值（无标题/默认封面/空标签）', () => {
    memfs.reset(Object.fromEntries([
      post('bare.md', md('date: "2026-01-01"', '正文')),
    ]));
    return import('@/lib/content').then(({ getSortedPosts }) => {
      const [p] = getSortedPosts();
      expect(p.title).toBe('无标题');
      expect(p.tags).toEqual([]);
      expect(p.cover).toBeTruthy();
      expect(p.content).toContain('正文');
    });
  });

  it('缺失日期回退 1970-01-01，不抛异常；非常规格式原样保留', () => {
    memfs.reset(Object.fromEntries([
      post('bad-date.md', md('title: 坏日期\ndate: "2026.3.24"', '正文')),
      post('no-date.md', md('title: 没日期', '正文')),
    ]));
    return import('@/lib/content').then(({ getSortedPosts }) => {
      // Node 端 "2026.3.24" 可被 Date 解析，原样保留给 formatUpdateTime 处理
      expect(getSortedPosts().find((p) => p.slug === 'bad-date')?.date).toBe('2026.3.24');
      expect(getSortedPosts().find((p) => p.slug === 'no-date')?.date).toBe('1970-01-01');
    });
  });
});

describe('lib/content getSortedChatters', () => {
  it('description 缺失时取正文前 60 字', () => {
    const body = '这是杂谈正文，应当出现在描述里。'.repeat(5);
    memfs.reset(Object.fromEntries([
      chatter('c1.md', md('title: 杂谈一\ndate: "2026-02-01"', body)),
    ]));
    return import('@/lib/content').then(({ getSortedChatters }) => {
      const [c] = getSortedChatters();
      expect(c.description.length).toBe(60);
      // gray-matter 正文以换行开头，截断后 trim 仍是正文开头
      expect(c.description.trim().startsWith('这是杂谈正文')).toBe(true);
    });
  });
});

describe('lib/content getMoments', () => {
  it('合并 moments/ 与 posts/moments/ 并按 id 去重（先扫到的优先）', () => {
    memfs.reset(Object.fromEntries([
      moment('m-1.md', md('id: m-1\ndate: "2026-05-01T08:00:00.000Z"\nlocation: 南昌\nimages:\n  - "/a.jpg"', '第一条')),
      // posts/moments/m-1.md 是重复文件，应被忽略
      [path.join(ROOT, 'posts', 'moments', 'm-1.md'), md('id: m-1\ndate: "2020-01-01"', '重复')],
      moment('m-2.md', md('id: m-2\ndate: "2026-05-02T08:00:00.000Z"', '第二条')),
    ]));
    return import('@/lib/content').then(({ getMoments }) => {
      const items = getMoments();
      expect(items).toHaveLength(2);
      const first = items.find((m) => m.id === 'm-1');
      expect(first?.content).toBe('第一条');
      expect(first?.images).toEqual(['/a.jpg']);
      expect(first?.location).toBe('南昌');
    });
  });

  it('跳过非 .md 文件', () => {
    memfs.reset(Object.fromEntries([
      moment('m-1.md', md('id: m-1\ndate: "2026-05-01"', '第一条')),
      [path.join(ROOT, 'moments', 'notes.txt'), '不是 markdown'],
    ]));
    return import('@/lib/content').then(({ getMoments }) => {
      expect(getMoments()).toHaveLength(1);
    });
  });
});

describe('lib/content 其它导出', () => {
  it('getPostSlugs 返回去掉 .md 的文件名', async () => {
    memfs.reset(Object.fromEntries([
      post('one.md', md('title: 一', '')),
      post('two.md', md('title: 二', '')),
      [path.join(ROOT, 'posts', 'ignore.txt'), 'x'],
    ]));
    const { getPostSlugs } = await import('@/lib/content');
    expect(getPostSlugs().sort()).toEqual(['one', 'two']);
  });

  it('getRecentPostLinks 排除当前文章并限制数量', async () => {
    memfs.reset(Object.fromEntries([
      post('a.md', md('title: A\ndate: "2026-03-01"', '')),
      post('b.md', md('title: B\ndate: "2026-03-02"', '')),
      post('c.md', md('title: C\ndate: "2026-03-03"', '')),
      post('d.md', md('title: D\ndate: "2026-03-04"', '')),
    ]));
    const { getRecentPostLinks } = await import('@/lib/content');
    const links = getRecentPostLinks('d', 2);
    expect(links.map((l) => l.slug)).toEqual(['c', 'b']);
    expect(links[0]).not.toHaveProperty('content');
  });
});

describe('lib/content safeParseDate（Safari 兼容解析，P3-3）', () => {
  it('空格分隔日期可解析，且与 T 分隔（Chrome 对空格格式的语义）结果一致', async () => {
    const { safeParseDate } = await import('@/lib/content');
    const d = safeParseDate('2026-03-24 10:30:00');
    expect(isNaN(d.getTime())).toBe(false);
    expect(d.getTime()).toBe(new Date('2026-03-24T10:30:00').getTime());
  });

  it('严格 ISO 原样透传；非目标格式的输入不改动、行为与 new Date 一致', async () => {
    const { safeParseDate } = await import('@/lib/content');
    expect(safeParseDate('2026-03-24T02:44:21.214Z').toISOString()).toBe('2026-03-24T02:44:21.214Z');
    // V8（Node/Chrome）能解析的点分格式原样透传（Safari 端解析不了，调用方自行兜底）
    expect(safeParseDate('2026.3.24').getTime()).toBe(new Date('2026.3.24').getTime());
    expect(isNaN(safeParseDate('not-a-date').getTime())).toBe(true);
  });
});

describe('lib/content formatUpdateTime', () => {
  it('哨兵值/空串返回“刚刚更新”', async () => {
    const { formatUpdateTime } = await import('@/lib/content');
    expect(formatUpdateTime('')).toBe('刚刚更新');
    expect(formatUpdateTime('1970-01-01')).toBe('刚刚更新');
  });

  it('无法解析的日期原样返回，不抛异常', async () => {
    const { formatUpdateTime } = await import('@/lib/content');
    expect(formatUpdateTime('not-a-date')).toBe('not-a-date');
    // Node 可解析的 "2026.3.24" 会被格式化（Safari 端解析不了，见 CODE-REVIEW P3-3）
    expect(formatUpdateTime('2026.3.24')).toBe('2026.03.24');
  });

  it('零点时间只显示日期，非零点带时分', async () => {
    const { formatUpdateTime } = await import('@/lib/content');
    // 本地时区零点（无时区后缀按本地解析）
    expect(formatUpdateTime('2026-03-24T00:00:00')).toBe('2026.03.24');
    expect(formatUpdateTime('2026-03-24 10:30:00')).toBe('2026.03.24 10:30');
  });
});

describe('lib/content readRawMarkdown', () => {
  it('目录不存在时返回空数组而非抛异常', async () => {
    const { readRawMarkdown } = await import('@/lib/content');
    expect(readRawMarkdown('posts')).toEqual([]);
  });

  it('拒绝白名单之外的目录名', async () => {
    const { readRawMarkdown } = await import('@/lib/content');
    memfs.reset({ [path.join(ROOT, 'secret', 'x.md')]: md('title: 机密', '') });
    // @ts-expect-error —— 故意传入非法目录名，运行时必须返回 []
    expect(readRawMarkdown('secret')).toEqual([]);
    // @ts-expect-error —— 拼上 .. 的目录穿越同样被拒
    expect(readRawMarkdown('../secret')).toEqual([]);
  });
});
