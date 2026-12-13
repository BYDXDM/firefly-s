"use client";

/**
 * 氛围开关：全站特效的统一门控。
 * 默认只开粒子（萤火虫/樱花），其余特效默认关、用户可在开关面板里打开。
 * 组件本身不删除，只是默认不渲染；偏好存 localStorage。
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type AtmosphereKey =
  | 'particles'   // 萤火虫/樱花 + 草地
  | 'splash'      // 开屏
  | 'danmaku'     // 背景弹幕
  | 'click'       // 点击特效
  | 'cybercat'    // CyberCat
  | 'momotalk'    // MomoTalk 通知
  | 'toolbox';    // 全局工具箱

export const ATMOSPHERE_DEFAULTS: Record<AtmosphereKey, boolean> = {
  particles: true,
  splash: false,
  danmaku: false,
  click: false,
  cybercat: false,
  momotalk: false,
  toolbox: false,
};

const LABELS: Record<AtmosphereKey, string> = {
  particles: '粒子（萤火虫/樱花）',
  splash: '开屏动画',
  danmaku: '背景弹幕',
  click: '点击特效',
  cybercat: 'CyberCat',
  momotalk: 'MomoTalk 通知',
  toolbox: '全局工具箱',
};

const STORAGE_KEY = 'firefly-atmosphere';

interface AtmosphereState {
  prefs: Record<AtmosphereKey, boolean>;
  toggle: (key: AtmosphereKey) => void;
}

const AtmosphereContext = createContext<AtmosphereState>({
  prefs: ATMOSPHERE_DEFAULTS,
  toggle: () => {},
});

export function AtmosphereProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState(ATMOSPHERE_DEFAULTS);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setPrefs({ ...ATMOSPHERE_DEFAULTS, ...JSON.parse(raw) });
    } catch { /* 隐私模式等场景下静默用默认 */ }
  }, []);

  const toggle = (key: AtmosphereKey) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  return (
    <AtmosphereContext.Provider value={{ prefs, toggle }}>
      {children}
    </AtmosphereContext.Provider>
  );
}

/** 某个特效的门：关着就不渲染 children */
export function AtmosphereGate({ name, children }: { name: AtmosphereKey; children: ReactNode }) {
  const { prefs } = useContext(AtmosphereContext);
  if (!prefs[name]) return null;
  return <>{children}</>;
}

/** 左下角氛围开关按钮 + 玻璃面板（桌面端显示，与被门控的特效同范围） */
export function AtmosphereToggle() {
  const { prefs, toggle } = useContext(AtmosphereContext);
  const [open, setOpen] = useState(false);

  return (
    <div className="hidden md:block fixed bottom-5 left-5 z-[80]">
      {open && (
        <div className="glass-strong absolute bottom-14 left-0 w-60 p-3 text-slate-800 dark:text-slate-100" role="group" aria-label="氛围特效开关">
          <p className="px-2 pb-2 text-xs font-bold tracking-wide opacity-70">氛围特效</p>
          {(Object.keys(LABELS) as AtmosphereKey[]).map((key) => (
            <button
              key={key}
              type="button"
              role="switch"
              aria-checked={prefs[key]}
              onClick={() => toggle(key)}
              className="flex min-h-11 w-full items-center justify-between rounded-xl px-2 text-sm font-medium transition-colors hover:bg-white/30 dark:hover:bg-white/10"
            >
              <span>{LABELS[key]}</span>
              <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${prefs[key] ? 'bg-teal-400' : 'bg-slate-400/50'}`}>
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${prefs[key] ? 'left-[22px]' : 'left-0.5'}`} />
              </span>
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-label="氛围特效开关"
        onClick={() => setOpen((v) => !v)}
        className="glass-strong flex h-11 items-center gap-1.5 px-4 text-sm font-bold text-slate-800 transition-transform hover:scale-105 active:scale-95 dark:text-slate-100"
        style={{ borderRadius: '999px' }}
      >
        <span aria-hidden>✦</span> 氛围
      </button>
    </div>
  );
}
