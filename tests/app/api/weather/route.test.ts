import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// 全局 fetch mock：天气上游全部拦截，不发真实请求
const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function jsonResponse(payload: unknown, ok = true, status = 200) {
  return { ok, status, json: async () => payload };
}

async function loadRoute() {
  vi.resetModules();
  return import('@/app/api/weather/route');
}

/** app/api/weather — 天气数据源兜底链（和风 → Open-Meteo → wttr.in） */
describe('GET /api/weather', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    delete process.env.QWEATHER_KEY;
  });

  it('Open-Meteo 成功：温度取整 + WMO 码映射（95 → 雷阵雨/302）', async () => {
    const { GET } = await loadRoute();
    fetchMock.mockResolvedValue(jsonResponse({ current: { temperature_2m: 21.6, weather_code: 95 } }));
    const res = await GET();
    const data = await res.json();
    expect(data.code).toBe('200');
    expect(data.source).toBe('open-meteo');
    expect(data.city).toBe('东莞');
    expect(data.now).toEqual({ temp: '22', text: '雷阵雨', icon: '302' });
  });

  it('未知 WMO 码回退多云/101', async () => {
    const { GET } = await loadRoute();
    fetchMock.mockResolvedValue(jsonResponse({ current: { temperature_2m: 10, weather_code: 9999 } }));
    const { now } = await (await GET()).json();
    expect(now).toEqual({ temp: '10', text: '多云', icon: '101' });
  });

  it('Open-Meteo 失败时兜底 wttr.in（中文描述优先，码映射兜底）', async () => {
    const { GET } = await loadRoute();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({}, false, 503)) // open-meteo 挂了
      .mockResolvedValueOnce(jsonResponse({
        current_condition: [{ temp_C: '31', weatherCode: '113', lang_zh: [{ value: ' 晴 ' }] }],
      })); // wttr.in
    const { now, source } = await (await GET()).json();
    expect(source).toBe('open-meteo'); // 未配 QWEATHER_KEY 时 source 恒为 open-meteo
    expect(now).toEqual({ temp: '31', text: '晴', icon: '100' });
  });

  it('全部数据源失败返回 500', async () => {
    const { GET } = await loadRoute();
    fetchMock.mockResolvedValue(jsonResponse({}, false, 503));
    const res = await GET();
    expect(res.status).toBe(500);
    expect((await res.json()).code).toBe('500');
  });

  it('配置 QWEATHER_KEY 时优先走和风天气', async () => {
    process.env.QWEATHER_KEY = 'q-key';
    const { GET } = await loadRoute();
    fetchMock.mockResolvedValue(jsonResponse({ code: '200', now: { temp: '28', text: '晴', icon: '100' } }));
    const { code, source, now } = await (await GET()).json();
    expect(code).toBe('200');
    expect(source).toBe('qweather');
    expect(now.temp).toBe('28');
    // 第一个 host 命中，只应发起一次上游请求
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('api.qweather.com');
  });

  it('和风两个 host 都失败时降级 Open-Meteo', async () => {
    process.env.QWEATHER_KEY = 'q-key';
    const { GET } = await loadRoute();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({}, false, 403))
      .mockResolvedValueOnce(jsonResponse({}, false, 403))
      .mockResolvedValueOnce(jsonResponse({ current: { temperature_2m: 5, weather_code: 0 } }));
    const { source, now } = await (await GET()).json();
    expect(source).toBe('qweather');
    expect(now.temp).toBe('5');
  });
});
