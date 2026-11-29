import { describe, it, expect, beforeEach, vi } from 'vitest';
import { makeReq } from '../../../helpers/req';

// 数据层 mock：不读真实文件系统
const { contentMocks } = vi.hoisted(() => ({
  contentMocks: {
    getSortedPosts: vi.fn(),
    getSortedChatters: vi.fn(),
    getMoments: vi.fn(),
  },
}));
vi.mock('@/lib/content', () => ({
  getSortedPosts: contentMocks.getSortedPosts,
  getSortedChatters: contentMocks.getSortedChatters,
  getMoments: contentMocks.getMoments,
}));

import { GET } from '@/app/api/search/route';

function post(overrides: Record<string, unknown> = {}) {
  return {
    slug: 'hello',
    title: '你好世界',
    description: '第一篇博客',
    date: '2026-03-24',
    tags: ['日常'],
    content: '',
    ...overrides,
  };
}

/** app/api/search — 全局搜索接口（数据层 mock，验证 q 过滤与排序逻辑） */
describe('GET /api/search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    contentMocks.getSortedPosts.mockReturnValue([
      post({ slug: 'a-post', title: '爱丽丝立绘攻略', tags: ['蔚蓝档案'], date: '2026-03-25' }),
      post({ slug: 'b-post', title: '面包烘焙入门', description: '烤箱温度', tags: ['生活'], date: '2026-03-24' }),
    ]);
    contentMocks.getSortedChatters.mockReturnValue([
      post({ slug: 'c-one', title: '杂谈一则', description: '随便聊聊', tags: [], date: '2026-03-26' }),
    ]);
    contentMocks.getMoments.mockReturnValue([
      { id: 'm-1', date: '2026-03-27', location: '', images: [], content: '今天天气不错' },
    ]);
  });

  it('无 q 时返回全量索引，按日期倒序', async () => {
    const res = await GET(makeReq('http://localhost/api/search'));
    const data = await res.json();
    expect(data.items.map((i: { url: string }) => i.url)).toEqual([
      '/moments', '/chatter/c-one', '/posts/a-post', '/posts/b-post',
    ]);
  });

  it('description 缺失时从正文提取纯文本兜底', async () => {
    contentMocks.getSortedPosts.mockReturnValue([
      post({ slug: 'no-desc', title: '无描述', description: '', content: '```js\ncode\n```\n#标题 *重点* 正文内容', date: '2026-03-28' }),
    ]);
    const res = await GET(makeReq('http://localhost/api/search'));
    const data = await res.json();
    const target = data.items.find((i: { slug: string }) => i.slug === 'no-desc');
    expect(target.description).toBe('标题 重点 正文内容');
  });

  it('按 q 过滤：命中标题 / 描述 / 标签，大小写不敏感', async () => {
    const res = await GET(makeReq('http://localhost/api/search?q=%E7%88%B1%E4%B8%BD%E4%B8%9D'));
    const data = await res.json();
    expect(data.items).toHaveLength(1);
    expect(data.items[0].title).toBe('爱丽丝立绘攻略');

    const res2 = await GET(makeReq('http://localhost/api/search?q=烤箱'));
    const data2 = await res2.json();
    expect(data2.items.map((i: { title: string }) => i.title)).toEqual(['面包烘焙入门']);

    const res3 = await GET(makeReq('http://localhost/api/search?q=%E8%94%9A%E8%93%9D%E6%A1%A3%E6%A1%88'));
    const data3 = await res3.json();
    expect(data3.items.map((i: { title: string }) => i.title)).toEqual(['爱丽丝立绘攻略']);
  });

  it('q 无匹配时返回空列表', async () => {
    const res = await GET(makeReq('http://localhost/api/search?q=不存在的关键词xyz'));
    const data = await res.json();
    expect(data.items).toEqual([]);
  });

  it('数据层抛异常时返回 500 与错误信息', async () => {
    contentMocks.getSortedPosts.mockImplementation(() => {
      throw new Error('磁盘炸了');
    });
    const res = await GET(makeReq('http://localhost/api/search'));
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).toBe('磁盘炸了');
  });
});
