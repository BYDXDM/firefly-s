import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

// framer-motion 直通 mock：toast 显隐同步生效，无动画干扰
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

import { ToastProvider, useToast } from '@/components/ToastProvider';

function Probe({ text, type }: { text: string; type?: 'success' | 'warning' | 'error' | 'info' }) {
  const { showToast } = useToast();
  return <button onClick={() => showToast(text, type)}>触发</button>;
}

/** components/ToastProvider — 全局 toast（渲染 + 类型样式 + 3s 自动消失） */
describe('ToastProvider', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('showToast 渲染消息文本', async () => {
    render(
      <ToastProvider>
        <Probe text="保存成功" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('触发'));
    expect(await screen.findByText('保存成功')).toBeInTheDocument();
  });

  it('不同类型使用不同配色（error 红 / info 靛）', async () => {
    render(
      <ToastProvider>
        <Probe text="出错了" type="error" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('触发'));
    const toast = await screen.findByText('出错了');
    expect(toast.closest('.bg-red-500\\/90') ?? toast.closest('[class*="bg-red-500"]')).not.toBeNull();
  });

  it('3 秒后自动消失', async () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Probe text="一闪而过" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('触发'));
    expect(screen.getByText('一闪而过')).toBeInTheDocument();

    // AnimatePresence 已被直通 mock，消失是同步的
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(screen.queryByText('一闪而过')).not.toBeInTheDocument();
  });

  it('Provider 外使用 useToast 抛出明确错误', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function Outside() {
      useToast();
      return null;
    }
    expect(() => render(<Outside />)).toThrow('useToast 必须在 ToastProvider 内部使用');
    spy.mockRestore();
  });
});
