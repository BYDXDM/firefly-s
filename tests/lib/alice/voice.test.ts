import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from 'vitest';
import { createAliceVoiceEngine, type AliceVoiceEngine } from '@/lib/alice/voice';
import { ALICE_VOICE_LINES, VOICE_BANG, POOL_FEED } from '@/data/alice-voice-lines';

interface FakeAudio {
  src: string;
  preload: string;
  currentTime: number;
  duration: number;
  paused: boolean;
  play: Mock;
  pause: Mock;
  addEventListener: Mock;
  removeEventListener: Mock;
  onended: (() => void) | null;
}

const audios: FakeAudio[] = [];

/** 可编程 Fake Audio：可手工 resolve play()，可触发 loadedmetadata / ended */
function makeFakeAudio(src: string): FakeAudio {
  const audio: FakeAudio = {
    src,
    preload: '',
    currentTime: 0,
    duration: NaN,
    paused: true,
    play: vi.fn(() => Promise.resolve()),
    pause: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    onended: null,
  };
  audios.push(audio);
  return audio;
}

function setup(opts?: { voiceOn?: boolean }) {
  const lines: ({ main: string; sub?: string } | null)[] = [];
  const onLine = vi.fn((line: { main: string; sub?: string } | null) => { lines.push(line); });
  const engine = createAliceVoiceEngine({
    isVoiceOn: () => opts?.voiceOn ?? true,
    onLine,
    // FakeAudio 结构兼容引擎用到的字段，这里做一次桥接断言
    audioFactory: makeFakeAudio as unknown as (src: string) => HTMLAudioElement,
  });
  return { engine, onLine, lines };
}

const SRC = '/voice/alice/lobby-2.mp3'; // dur 9.1

// fake audio 池每个用例前清空，避免跨 describe 串扰
beforeEach(() => {
  audios.length = 0;
});

/** lib/alice/voice — 爱丽丝语音引擎（fake timers + fake audio，无真实网络/音频） */
describe('语音引擎 speakVoice', () => {
  beforeEach(() => {
    audios.length = 0;
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('未注册的语音路径直接忽略，不炸', () => {
    const { engine, onLine } = setup();
    expect(() => engine.speakVoice('/voice/alice/not-exist.mp3')).not.toThrow();
    expect(onLine).not.toHaveBeenCalled();
  });

  it('显示日文+中文字幕，时长后收起并回调 onDone', () => {
    const { engine, onLine } = setup();
    const onDone = vi.fn();
    engine.speakVoice(SRC, onDone);

    expect(onLine).toHaveBeenNthCalledWith(1, { main: ALICE_VOICE_LINES[SRC].jp, sub: ALICE_VOICE_LINES[SRC].cn });
    expect(onDone).not.toHaveBeenCalled();

    vi.advanceTimersByTime(9100 + 400);
    expect(onLine).toHaveBeenLastCalledWith(null);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('voiceOn=false 时只显示字幕不发声', () => {
    const { engine } = setup({ voiceOn: false });
    engine.speakVoice(SRC);
    expect(audios).toHaveLength(0);
  });

  it('voiceOn=true 时播放音频，ended 事件触发收起', () => {
    const { engine, onLine } = setup();
    engine.speakVoice(SRC);
    const audio = audios.find((a) => a.src === SRC);
    expect(audio?.play).toHaveBeenCalled();

    // 音频真实时长比兜底 dur 短：ended 先到，字幕应提前收起
    expect(audio?.onended).toBeTypeOf('function');
    audio!.duration = 3;
    audio!.onended!();
    expect(onLine).toHaveBeenLastCalledWith(null);
  });

  it('元数据到达时按真实时长重新兜底（loadedmetadata 校正）', () => {
    const { engine, onLine } = setup();
    engine.speakVoice(SRC);
    const audio = audios.find((a) => a.src === SRC)!;
    // 传入 20s 的元数据：9.5s 时不应收起，20.5s 时应收起
    const listener = audio.addEventListener.mock.calls.find((c) => c[0] === 'loadedmetadata')?.[1] as () => void;
    audio.duration = 20;
    listener();
    vi.advanceTimersByTime(10000);
    expect(onLine).toHaveBeenLastCalledWith({ main: ALICE_VOICE_LINES[SRC].jp, sub: ALICE_VOICE_LINES[SRC].cn });
    vi.advanceTimersByTime(10800);
    expect(onLine).toHaveBeenLastCalledWith(null);
  });
});

describe('语音引擎取消语义（操作计数）', () => {
  beforeEach(() => {
    audios.length = 0;
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('cancel 之后：旧字幕收起、音频停止、旧 onDone 不再触发', () => {
    const { engine, onLine } = setup();
    const onDone = vi.fn();
    engine.speakVoice(SRC, onDone);
    engine.cancel();

    expect(onLine).toHaveBeenLastCalledWith(null);
    expect(audios.every((a) => a.onended === null)).toBe(true);

    vi.advanceTimersByTime(20000);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('新语音覆盖旧语音：只有最新的 onDone 触发', () => {
    const { engine } = setup();
    const firstDone = vi.fn();
    const secondDone = vi.fn();
    engine.speakVoice(SRC, firstDone);
    engine.speakVoice('/voice/alice/lobby-3.mp3', secondDone);

    vi.advanceTimersByTime(9500 + 400);
    expect(secondDone).toHaveBeenCalledTimes(1);
    // 第一条的 9100+400 兜底已过，但操作已被作废
    expect(firstDone).not.toHaveBeenCalled();
  });

  it('dispose 后一切回调永久作废', () => {
    const { engine, onLine } = setup();
    const onDone = vi.fn();
    engine.speakVoice(SRC, onDone);
    engine.dispose();

    vi.advanceTimersByTime(60000);
    expect(onDone).not.toHaveBeenCalled();
    expect(onLine).toHaveBeenLastCalledWith(null);
  });
});

describe('语音引擎 speakText', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('纯文字台词只出字幕不发声，超时后收起', () => {
    const { engine, onLine } = setup();
    const onDone = vi.fn();
    engine.speakText('通信故障了……', 8000, onDone);

    expect(onLine).toHaveBeenCalledWith({ main: '通信故障了……' });
    expect(audios).toHaveLength(0);

    vi.advanceTimersByTime(8000);
    expect(onLine).toHaveBeenLastCalledWith(null);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('长文本按 80ms/字 拉长展示，上限 30s', () => {
    const { engine, onLine } = setup();
    engine.speakText('啊'.repeat(500));
    vi.advanceTimersByTime(29999);
    expect(onLine).toHaveBeenLastCalledWith({ main: '啊'.repeat(500) });
    vi.advanceTimersByTime(1);
    expect(onLine).toHaveBeenLastCalledWith(null);
  });
});

describe('pickVoice 轮换池', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('每两次普通触发插入一次邦吧咔邦，且不连续重复', () => {
    const { engine } = setup();
    const pool = POOL_FEED; // 3 条
    const picks = Array.from({ length: 8 }, () => engine.pickVoice(pool, 'feed'));

    // 偶数次（2/4/6/8）是 BANG
    expect(picks[1]).toBe(VOICE_BANG);
    expect(picks[3]).toBe(VOICE_BANG);
    expect(picks[5]).toBe(VOICE_BANG);
    expect(picks[7]).toBe(VOICE_BANG);
    // 奇数次从池里出，且洗牌队列内不重复
    const normalPicks = [picks[0], picks[2], picks[4], picks[6]];
    expect(new Set(normalPicks.slice(0, 3)).size).toBe(3); // 3 条各出现一次
    expect(normalPicks.every((p) => pool.includes(p))).toBe(true);
  });

  it('不同池各自维护洗牌队列', () => {
    const { engine } = setup();
    const idle = ['/a.mp3', '/b.mp3'];
    const feed = ['/c.mp3', '/d.mp3'];
    const a = engine.pickVoice(idle, 'idle');
    engine.pickVoice(feed, 'feed');
    const b = engine.pickVoice(idle, 'idle');
    expect(new Set([a, b])).toEqual(new Set(idle));
  });
});

describe('askAlice 对话请求', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('正常回复：trim 后回调 onReply', async () => {
    const { engine, onLine } = setup();
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ reply: '  老师你好！  ' }), { status: 200 }));
    const onReply = vi.fn();
    const onError = vi.fn();
    engine.askAlice('你好', { onReply, onError });
    await vi.waitFor(() => expect(onReply).toHaveBeenCalledWith('老师你好！'));
    expect(onError).not.toHaveBeenCalled();
    // askAlice 会先 cancel 收起旧字幕
    expect(onLine).toHaveBeenCalledWith(null);
  });

  it('HTTP 错误 / 无 reply 字段 / 空回复一律走 onError', async () => {
    const { engine } = setup();
    const onReply = vi.fn();
    const onError = vi.fn();
    vi.mocked(fetch).mockResolvedValue(new Response('boom', { status: 500 }));
    engine.askAlice('hi', { onReply, onError });
    await vi.waitFor(() => expect(onError).toHaveBeenCalled());
    expect(onReply).not.toHaveBeenCalled();

    const onReply2 = vi.fn();
    const onError2 = vi.fn();
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ reply: '   ' }), { status: 200 }));
    engine.askAlice('hi', { onReply: onReply2, onError: onError2 });
    await vi.waitFor(() => expect(onError2).toHaveBeenCalled());
    expect(onReply2).not.toHaveBeenCalled();
  });

  it('并发请求只有最后一个生效（请求折叠）', async () => {
    const { engine } = setup();
    let resolve1!: (v: Response) => void;
    let resolve2!: (v: Response) => void;
    const p1 = new Promise<Response>((r) => (resolve1 = r));
    const p2 = new Promise<Response>((r) => (resolve2 = r));
    vi.mocked(fetch).mockReturnValueOnce(p1 as unknown as Promise<Response>).mockReturnValueOnce(p2 as unknown as Promise<Response>);

    const onReply1 = vi.fn();
    const onReply2 = vi.fn();
    const onError = vi.fn();
    engine.askAlice('第一条', { onReply: onReply1, onError });
    engine.askAlice('第二条', { onReply: onReply2, onError });

    // 两条都返回：只有最后一条生效，第一条被操作计数作废
    resolve1(new Response(JSON.stringify({ reply: '过期回复' }), { status: 200 }));
    resolve2(new Response(JSON.stringify({ reply: '最终回复' }), { status: 200 }));
    await vi.waitFor(() => expect(onReply2).toHaveBeenCalledWith('最终回复'));
    expect(onReply1).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });
});

describe('引擎接口形状', () => {
  it('暴露完整的 AliceVoiceEngine 接口', () => {
    const engine: AliceVoiceEngine = setup().engine;
    for (const m of ['speakVoice', 'speakText', 'cancel', 'dispose', 'pickVoice', 'askAlice']) {
      expect(typeof (engine as unknown as Record<string, unknown>)[m]).toBe('function');
    }
  });
});
