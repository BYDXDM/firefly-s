import { describe, it, expect } from 'vitest';
import { renderMarkdown } from '@/lib/markdown';

/**
 * lib/markdown — 全站唯一 Markdown 渲染入口（清洗 + 消毒 + 高亮 + 公式 + TOC）
 * 纯函数管线，无外部依赖，直接调用即可。
 */
describe('renderMarkdown 清洗（cleanMarkdown）', () => {
  it('统一 CRLF 为 LF，剔除零宽字符', async () => {
    const { html } = await renderMarkdown('第一行\r\n第二行\u200B第三行\uFEFF');
    expect(html).toContain('第一行');
    expect(html).toContain('第二行');
    expect(html).toContain('第三行');
    expect(html).not.toMatch(/[\u200B-\u200D\uFEFF]/);
  });

  it('修复数字列表缺空格（1.百度 -> 1. 百度）', async () => {
    const { html } = await renderMarkdown('1.百度\n2.阿里');
    expect(html).toContain('百度');
    expect(html).toContain('阿里');
    expect(html).toMatch(/<li>/);
  });

  it('正文 3+ 连续换行注入 <br/>，拯救被吞掉的空行', async () => {
    const { html } = await renderMarkdown('甲\n\n\n\n乙');
    expect((html.match(/<br\s*\/?>/g) || []).length).toBe(2);
  });

  it('代码块内的数字列表与空行不被清洗破坏', async () => {
    const code = '```\n1.baidu\n\n\n\nintact\n```';
    const { html } = await renderMarkdown(`前言\n\n${code}\n\n后记`);
    // 列表补空格不得进入代码块（1.e5 / //1.下载 之类内容曾被污染）
    expect(html).toContain('1.baidu');
    expect(html).toContain('intact');
    // 代码块里的空行不应被注入 <br/>
    expect((html.match(/<br\s*\/?>/g) || []).length).toBe(0);
  });
});

describe('renderMarkdown 消毒（rehype-sanitize，防存储型 XSS）', () => {
  it('剥离 <script> 标签', async () => {
    const { html } = await renderMarkdown('正文<script>alert(1)</script>结束');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('alert(1)</script>');
    expect(html).toContain('正文');
  });

  it('剥离 img 的 onerror 事件属性', async () => {
    const { html } = await renderMarkdown('<img src="x" onerror="alert(1)">');
    expect(html).not.toContain('onerror');
    expect(html).toContain('<img');
  });

  it('剥离 javascript: 协议链接', async () => {
    const { html } = await renderMarkdown('[点我](javascript:alert(1))');
    expect(html).not.toMatch(/href="javascript:/i);
  });

  it('保留注入的 <br/> 与正常链接', async () => {
    const { html } = await renderMarkdown('甲\n\n\n\n乙\n\n[首页](https://example.com)');
    expect(html).toMatch(/<br\s*\/?>/);
    expect(html).toMatch(/href="https:\/\/example\.com"/);
  });
});

describe('renderMarkdown 目录提取（extractToc）', () => {
  it('提取 1-3 级标题，id 为小写 + 空白转 -', async () => {
    const { toc } = await renderMarkdown('# 大标题\n\n## Second Level\n\n### 三级 标题');
    expect(toc).toEqual([
      { level: 1, text: '大标题', id: '大标题' },
      { level: 2, text: 'Second Level', id: 'second-level' },
      { level: 3, text: '三级 标题', id: '三级-标题' },
    ]);
  });

  it('跳过代码围栏内的 # 注释行（避免幽灵目录项）', async () => {
    const { toc } = await renderMarkdown('# 真标题\n\n```python\n# 这是注释不是标题\nprint(1)\n```\n\n## 真二级');
    expect(toc.map((t) => t.text)).toEqual(['真标题', '真二级']);
  });

  it('4 级及以下标题不进目录', async () => {
    const { toc } = await renderMarkdown('#### 太深了\n##### 更深');
    expect(toc).toEqual([]);
  });
});

describe('renderMarkdown 渲染增强', () => {
  it('GFM 表格可以渲染', async () => {
    const { html } = await renderMarkdown('| A | B |\n| - | - |\n| 1 | 2 |');
    expect(html).toContain('<table>');
  });

  it('行内数学公式经 KaTeX 渲染', async () => {
    const { html } = await renderMarkdown('质能方程 $E=mc^2$ 很有名');
    expect(html).toMatch(/katex/);
  });

  it('代码高亮输出 hljs class', async () => {
    const { html } = await renderMarkdown('```js\nconst a = 1;\n```');
    expect(html).toMatch(/hljs/);
  });
});
