import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

// IP 归属地探测 mock：固定返回东莞市，绝不发真实请求
vi.mock('@/lib/visitorGeo', () => ({
  detectVisitorLocation: vi.fn(async () => ({ province: '广东省', city: '东莞市' })),
}));

import WeatherTool from '@/components/toolbox/WeatherTool';

let fetchMock: ReturnType<typeof vi.fn>;
function jsonResponse(payload: unknown, ok = true) {
  return { ok, status: ok ? 200 : 500, json: async () => payload };
}

/** components/toolbox/WeatherTool — 天气小工具（visitorGeo/fetch mock，验证数据展示与图标分支） */
describe('WeatherTool', () => {
  beforeEach(() => {
    sessionStorage.clear();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  it('定位成功 → Open-Meteo 数据正常展示（温度/城市/文案）', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [{ latitude: 23.02, longitude: 113.75 }] }))
      .mockResolvedValueOnce(jsonResponse({ current: { temperature_2m: 25.4, weather_code: 0 } }));

    render(<WeatherTool />);
    expect(await screen.findByText('25°')).toBeInTheDocument();
    expect(screen.getByText('东莞市')).toBeInTheDocument();
    expect(screen.getByText('晴')).toBeInTheDocument();
  });

  it('雷阵雨（WMO 95 → 和风码 302）显示雷电图标而非普通雨滴', async () => {
    // 回归用例：getWeatherIcon 的 300-399 分支曾排在 302-304 之前，雷暴图标永不可达
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [{ latitude: 23.02, longitude: 113.75 }] }))
      .mockResolvedValueOnce(jsonResponse({ current: { temperature_2m: 26, weather_code: 95 } }));

    const { container } = render(<WeatherTool />);
    expect(await screen.findByText('雷阵雨')).toBeInTheDocument();
    // CloudLightning 图标类名 text-violet-400（修复后 302-304 优先命中）
    expect(container.querySelector('.text-violet-400')).not.toBeNull();
    expect(container.querySelector('.text-blue-400')).toBeNull();
  });

  it('定位成功但地理编码无结果 → 兜底站内 /api/weather', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [] })) // geocoding 无结果
      .mockResolvedValueOnce(jsonResponse({ code: '200', city: '东莞', source: 'open-meteo', now: { temp: '18', text: '多云', icon: '101' } }));

    render(<WeatherTool />);
    expect(await screen.findByText('18°')).toBeInTheDocument();
    expect(screen.getByText('多云')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/weather'))).toBe(true);
  });

  it('一切数据源失败 → 显示失败态与重试按钮', async () => {
    fetchMock.mockRejectedValue(new Error('network down'));
    render(<WeatherTool />);
    expect(await screen.findByText(/天气服务暂时不可用/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /重试/ })).toBeInTheDocument();
  });
});
