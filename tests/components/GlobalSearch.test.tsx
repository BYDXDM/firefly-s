import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

// framer-motion 直通 mock：jsdom 下无动画，开/关同步生效
vi.mock('framer-motion', async () => {
  const React = await import('react');
  const passthrough = (props: Record<string, unknown>) => {
    const { initial, animate, exit, transition, whileHover, whileTap, variants, ...rest } = props;
    return React.createElement('div', rest);
  };
  return {
    AnimatePresence: ({ children }: { children?: React.ReactNode }) => children,
    motion: { div: passthrough },
  };
});

import GlobalSearch from '@/components/GlobalSearch';

const RESULTS = {
  items: [
    { slug: 'alice', title: '爱丽丝立绘攻略', type: 'post', date: '2026-03-25', description: '全角色评价', tags: ['蔚蓝档案'], url: '/posts/alice' },
    { slug: 'bread', title: '面包烘焙入门', type: 'post', date: '2026-03-24', description: '烤箱温度详解', tags: ['生活'], url: '/posts/bread' },
  ],
};

/** components/GlobalSearch — Ctrl+K 全局搜索（fetch mock + 防抖 + 客户端兜底过滤） */
describe('GlobalSearch', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  // 注意：fake timers 下 findBy*/waitFor 无法推进，open 是同步 setState，用 getBy*
  function openWithCtrlK() {
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    return screen.getByPlaceholderText('搜索文章、杂谈、说说...（ESC 关闭）');
  }

  it('默认关闭；Ctrl+K 唤起，再按 ESC 关闭', () => {
    render(<GlobalSearch />);
    expect(screen.queryByPlaceholderText(/搜索文章/)).not.toBeInTheDocument();

    openWithCtrlK();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByPlaceholderText(/搜索文章/)).not.toBeInTheDocument();
  });

  it('输入防抖 220ms 后请求 /api/search 并渲染结果（标题高亮 <mark>）', async () => {
    fetchMock.mockResolvedValue({ json: async () => RESULTS });
    render(<GlobalSearch />);
    const input = openWithCtrlK();

    fireEvent.change(input, { target: { value: '爱丽丝' } });
    // 防抖期内不请求
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(fetchMock).not.toHaveBeenCalled();

    await act(async () => { await vi.advanceTimersByTimeAsync(120); });
    expect(fetchMock).toHaveBeenCalledWith('/api/search?q=%E7%88%B1%E4%B8%BD%E4%B8%9D');

    // 标题被 <mark> 高亮拆成多段，用 textContent 断言完整标题
    const heading = screen.getAllByRole('link').map((l) => l.querySelector('h4')?.textContent);
    expect(heading).toContain('爱丽丝立绘攻略');
    // 命中关键词包上 <mark>
    const marks = screen.getAllByRole('link').flatMap((l) => Array.from(l.querySelectorAll('mark')));
    expect(marks.some((m) => m.textContent === '爱丽丝')).toBe(true);
  });

  it('服务端返回未过滤的全量列表时，客户端按标题/描述/标签二次过滤', async () => {
    fetchMock.mockResolvedValue({ json: async () => RESULTS });
    render(<GlobalSearch />);
    const input = openWithCtrlK();

    fireEvent.change(input, { target: { value: '烤箱' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });

    // “爱丽丝立绘攻略”不含“烤箱”，应被兜底过滤掉
    expect(screen.queryByText('爱丽丝立绘攻略')).not.toBeInTheDocument();
    expect(screen.getByText('面包烘焙入门')).toBeInTheDocument();
  });

  it('描述命中也可过滤，标签命中也可过滤', async () => {
    fetchMock.mockResolvedValue({ json: async () => RESULTS });
    render(<GlobalSearch />);
    const input = openWithCtrlK();

    fireEvent.change(input, { target: { value: '温度' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(screen.getByText('面包烘焙入门')).toBeInTheDocument();

    fireEvent.change(input, { target: { value: '蔚蓝档案' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(screen.getByText('爱丽丝立绘攻略')).toBeInTheDocument();
    expect(screen.queryByText('面包烘焙入门')).not.toBeInTheDocument();
  });

  it('清空输入不发请求；请求失败静默清空结果不崩溃', async () => {
    fetchMock.mockResolvedValue({ json: async () => RESULTS });
    render(<GlobalSearch />);
    const input = openWithCtrlK();

    fireEvent.change(input, { target: { value: '  ' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText('输入关键词开始搜索吧~')).toBeInTheDocument();

    fetchMock.mockRejectedValue(new Error('network down'));
    fireEvent.change(input, { target: { value: 'abc' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(screen.getByText('没有找到相关的内容喵~')).toBeInTheDocument();
  });
});
