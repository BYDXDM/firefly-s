import 'katex/dist/katex.min.css';
import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "../components/ThemeProvider";
import BackgroundEffects from "../components/BackgroundEffects";
import { MusicProvider } from "../components/MusicProvider";
import FloatingPlayer from "../components/FloatingPlayer";
import { siteConfig } from "../siteConfig";
import ClickEffect from "../components/ClickEffect";
import BackgroundSlider from "../components/BackgroundSlider";
import GlobalToolbox from "../components/GlobalToolbox";
import SplashScreen from "../components/SplashScreen";
import CyberCat from '../components/CyberCat';
import DanmakuBackground from '../components/DanmakuBackground';
import MobileBackButton from '../components/MobileBackButton';
import GlobalSearch from '../components/GlobalSearch';
import MomoTalkNotice from '../components/MomoTalkNotice';
import { getSortedPosts } from '../lib/content';
import { AtmosphereProvider, AtmosphereGate, AtmosphereToggle } from '../components/Atmosphere';

export const metadata: Metadata = {
  // OG 相对地址（og-image 等）的解析基准；不设置会退化成当前 host（dev 下是 localhost，分享图会失效）
  metadataBase: new URL('https://firefly-s.vercel.app'),
  title: siteConfig.title,
  description: siteConfig.bio,
  icons: {
    icon: siteConfig.faviconUrl,
    apple: siteConfig.faviconUrl,
  },
  manifest: '/manifest.json',
  alternates: {
    types: { 'application/rss+xml': '/rss.xml' },
  },
  openGraph: {
    title: siteConfig.title,
    description: siteConfig.bio,
    url: 'https://firefly-s.vercel.app',
    siteName: siteConfig.title,
    locale: 'zh_CN',
    type: 'website',
    images: [{ url: '/og-image.jpg', width: 1200, height: 630, alt: siteConfig.title }],
  },
  twitter: {
    card: 'summary_large_image',
    title: siteConfig.title,
    description: siteConfig.bio,
    images: ['/og-image.jpg'],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `
              try {
                if (sessionStorage.getItem('hasSeenSplash') === 'true') {
                  document.documentElement.classList.add('splash-seen');
                }
              } catch (e) {}
            `
          }}
        />
      </head>

      <body className="w-screen overflow-x-hidden min-h-full flex flex-col relative transition-colors duration-1000 bg-slate-50 dark:bg-slate-950 font-sans">
        <ThemeProvider>
        <AtmosphereProvider>

          <AtmosphereGate name="splash"><SplashScreen /></AtmosphereGate>

          <MusicProvider>
            <div id="app-mount-root" className="flex-1 flex flex-col transition-opacity duration-1000">
              <div className="fixed inset-0 z-[-1] pointer-events-none overflow-hidden">
                {!siteConfig.useGradient && <BackgroundSlider />}
                <div className="absolute inset-0 z-[-9] bg-white/30 dark:bg-slate-900/40 backdrop-blur-md mobile-no-backdrop transition-colors duration-1000"></div>

                {/* 性能：渐变流动改用 transform 位移动画（合成器执行），不再用 background-position 每帧全屏重绘 */}
                <div className="absolute inset-0 z-[-8] opacity-60 dark:opacity-20 mix-blend-color transition-opacity duration-1000 overflow-hidden mobile-static-gradient">
                  <div
                    className="absolute top-0 left-0 h-full w-[400%] transform-gpu"
                    style={{
                      background: `linear-gradient(-45deg, ${siteConfig.themeColors.join(', ')})`,
                      animation: 'gradientFlow 30s ease infinite',
                    }}
                  ></div>
                </div>

                <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-white/40 dark:bg-teal-900/20 blur-[100px] rounded-full z-[-7] md:mix-blend-overlay mobile-hide-expensive"></div>
                <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-teal-300/30 dark:bg-sky-900/30 blur-[100px] rounded-full z-[-7] md:mix-blend-overlay mobile-hide-expensive"></div>

                <div className="hidden md:block absolute inset-0 w-full h-full">
                  <AtmosphereGate name="particles"><BackgroundEffects /></AtmosphereGate>
                </div>
              </div>

              <div className="hidden md:block">
                <AtmosphereGate name="danmaku"><DanmakuBackground /></AtmosphereGate>
              </div>

              <div className="relative z-10 flex-1 flex flex-col">
                {children}
              </div>

              <div className="hidden md:block">
                <FloatingPlayer />
              </div>

              <div className="hidden md:block">
                <AtmosphereGate name="toolbox"><GlobalToolbox /></AtmosphereGate>
              </div>

              <div className="md:hidden block">
                <MobileBackButton />
              </div>

              <div className="hidden md:block">
                <AtmosphereGate name="click"><ClickEffect /></AtmosphereGate>
              </div>
            </div>

            <style suppressHydrationWarning dangerouslySetInnerHTML={{ __html: `
              @keyframes gradientFlow {
                0% { transform: translateX(0); }
                50% { transform: translateX(-50%); }
                100% { transform: translateX(0); }
              }
            `}} />
          </MusicProvider>

          <div className="hidden md:block"><AtmosphereGate name="cybercat"><CyberCat /></AtmosphereGate></div>

          <div className="hidden md:block"><AtmosphereGate name="momotalk"><MomoTalkNotice latest={getSortedPosts()[0] ? { slug: getSortedPosts()[0].slug, title: getSortedPosts()[0].title, formattedDate: getSortedPosts()[0].formattedDate } : null} /></AtmosphereGate></div>

          <GlobalSearch />
          <AtmosphereToggle />
        </AtmosphereProvider>

        </ThemeProvider>
      </body>
    </html>
  );
}
