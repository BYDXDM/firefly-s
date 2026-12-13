"use client";

import Link from 'next/link';
import { useState, useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { motion, AnimatePresence, useMotionValue, useSpring, useTransform, PanInfo } from 'framer-motion';
import { siteConfig } from '../siteConfig';

export default function Navbar() {
  const [showNav, setShowNav] = useState(true);
  const [lastScrollY, setLastScrollY] = useState(0);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const isDraggingRef = useRef(false);

  // --- 🌟 物理引擎：菜单转动逻辑 ---
  const wheelRef = useRef<HTMLDivElement>(null);
  const rawRotation = useMotionValue(0);
  const smoothRotation = useSpring(rawRotation, { stiffness: 200, damping: 25 });
  const inverseRotation = useTransform(smoothRotation, (r) => -r);

  const handlePan = (event: any, info: PanInfo) => {
    if (!wheelRef.current) return;
    const rect = wheelRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const currX = info.point.x;
    const currY = info.point.y;
    const prevX = currX - info.delta.x;
    const prevY = currY - info.delta.y;
    const prevAngle = Math.atan2(prevY - centerY, prevX - centerX);
    const currAngle = Math.atan2(currY - centerY, currX - centerX);
    let deltaAngle = (currAngle - prevAngle) * (180 / Math.PI);
    if (deltaAngle > 180) deltaAngle -= 360;
    if (deltaAngle < -180) deltaAngle += 360;
    rawRotation.set(rawRotation.get() + deltaAngle);
  };

  // --- 🌟 物理引擎：手机端按钮拖拽逻辑 ---
  const dragY = useMotionValue(0);
  const [constraints, setConstraints] = useState({ top: 0, bottom: 0 });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const vh = window.innerHeight;
      setConstraints({
        top: -(vh / 2) + 80,
        bottom: (vh / 2) - 80
      });
    }
  }, []);

  useEffect(() => {
    if (isMobileMenuOpen) rawRotation.set(0);
  }, [isMobileMenuOpen, rawRotation]);

  // 控制 PC 端导航栏
  useEffect(() => {
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      if (currentScrollY > lastScrollY && currentScrollY > 80) {
        setShowNav(false);
      } else {
        setShowNav(true);
      }
      setLastScrollY(currentScrollY);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [lastScrollY]);

  // 主入口收敛为四个，其余收进「更多」下拉（页面都不删）
  const mainNavLinks = [
    { name: '文章', href: '/posts' },
    { name: '说说', href: '/moments' },
    { name: '项目', href: '/projects' },
    { name: '关于', href: '/about' },
  ];
  const moreNavLinks = [
    { name: '首页', href: '/' },
    { name: '时间线', href: '/timeline' },
    { name: '照片墙', href: '/photowall' },
    { name: '音乐', href: '/music' },
    { name: '游戏架', href: '/games' },
    { name: '灵境', href: '/tree' },
    { name: '杂谈', href: '/chatter' },
    { name: '友链', href: '/friends' },
    { name: '建议', href: '/feedback' },
    { name: '发布', href: '/admin' },
  ];
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isMoreOpen) return;
    const onDown = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) setIsMoreOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsMoreOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [isMoreOpen]);

  // 手机端轮盘：主入口在前 + 常用次级入口（灵境/建议/发布只在桌面「更多」里）
  const mobileNavLinks = [
    ...mainNavLinks,
    ...moreNavLinks.filter(link => !['/', '/tree', '/feedback', '/admin'].includes(link.href)),
  ];

  return (
    <>
      {/* PC端导航栏 */}
      <header className={`hidden md:block w-full fixed top-0 left-0 right-0 z-50 transition-all duration-500 border-b ${showNav ? 'translate-y-0' : '-translate-y-full'} bg-white/10 dark:bg-slate-900/30 backdrop-blur-[20px] backdrop-saturate-150 border-white/40 dark:border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.5),0_12px_32px_rgba(8,47,73,0.10)]`}>
        <div className="w-[90%] max-w-6xl mx-auto h-16 flex items-center justify-between px-4 sm:px-[30px] box-border">
          <Link href="/" className="text-xl font-black text-slate-800 dark:text-white tracking-tighter hover:text-sky-700 dark:hover:text-teal-300 transition-all duration-300">
            {siteConfig.navTitle || siteConfig.authorName}
            <span className="text-teal-500 mx-1">{siteConfig.navSuffix || 'の'}</span>
            {siteConfig.navAfter || '宝藏之地'}
          </Link>
          <nav className="flex items-center gap-2 text-sm font-bold">
            {mainNavLinks.map((link) => {
              const isActive = pathname === link.href || pathname.startsWith(`${link.href}/`);
              return (
                <Link key={link.href} href={link.href} className={`relative flex min-h-11 items-center rounded-full px-4 transition-colors ${isActive ? 'text-sky-700 dark:text-teal-300' : 'text-slate-700 dark:text-slate-200 hover:text-sky-700 dark:hover:text-teal-300'}`}>
                  {link.name}
                  {isActive && <span className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 bg-teal-400 rounded-full"></span>}
                </Link>
              );
            })}
            <div className="relative" ref={moreRef}>
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={isMoreOpen}
                onClick={() => setIsMoreOpen(v => !v)}
                className={`flex min-h-11 items-center gap-1 rounded-full px-4 transition-colors ${moreNavLinks.some(l => pathname === l.href) ? 'text-sky-700 dark:text-teal-300' : 'text-slate-700 dark:text-slate-200 hover:text-sky-700 dark:hover:text-teal-300'}`}
              >
                更多
                <span aria-hidden className={`text-[10px] transition-transform ${isMoreOpen ? 'rotate-180' : ''}`}>▾</span>
              </button>
              {isMoreOpen && (
                <div role="menu" className="glass-strong absolute right-0 top-full mt-2 grid w-52 grid-cols-2 gap-1 p-2">
                  {moreNavLinks.map((link) => (
                    <Link
                      key={link.href}
                      role="menuitem"
                      href={link.href}
                      onClick={() => setIsMoreOpen(false)}
                      className={`flex min-h-11 items-center justify-center rounded-xl px-2 transition-colors hover:bg-white/40 dark:hover:bg-white/10 ${pathname === link.href ? 'text-sky-700 dark:text-teal-300' : 'text-slate-700 dark:text-slate-200'}`}
                    >
                      {link.name}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </nav>
        </div>
      </header>

      {/* 📱 手机端：可拖拽吸附的触发球 */}
      <div className="md:hidden">
        <motion.button
          drag="y"
          dragConstraints={constraints}
          dragElastic={0.1}
          dragMomentum={false}
          style={{ y: dragY }}
          onDragStart={() => {
            isDraggingRef.current = true;
          }}
          onDragEnd={() => {
            setTimeout(() => {
              isDraggingRef.current = false;
            }, 100);
          }}
          onClick={() => {
            if (!isDraggingRef.current) {
              setIsMobileMenuOpen(true);
            }
          }}
          className={`fixed top-1/2 right-0 -translate-y-1/2 w-12 h-28 bg-sky-500/80 rounded-l-full shadow-[-5px_0_20px_rgba(2,132,199,0.4)] z-[60] flex items-center justify-center transition-all duration-500 border-y border-l border-white/30 touch-none ${isMobileMenuOpen ? 'translate-x-full opacity-0 pointer-events-none' : 'translate-x-0 opacity-100'}`}
        >
          <div className="flex flex-col gap-1.5 items-center justify-center mr-2">
            <div className="w-1.5 h-1.5 bg-white/90 rounded-full"></div>
            <div className="w-1.5 h-1.5 bg-white/90 rounded-full"></div>
            <div className="w-1.5 h-1.5 bg-white/90 rounded-full"></div>
          </div>
        </motion.button>

        {/* 2. 居中展开的巨型全圆转轴 */}
        <AnimatePresence>
          {isMobileMenuOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                onClick={() => setIsMobileMenuOpen(false)}
                className="fixed inset-0 bg-slate-900/60 z-[65] md:backdrop-blur-md"
              />

              {/* 移动端轮盘：进出只用 opacity+scale 合成器动画，去掉 rotate 弹簧
                  （rotate 会让带 backdrop-filter 的圆盘每帧重算模糊，是切页/开关卡顿主因） */}
              <motion.div
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.7, opacity: 0 }}
                transition={{ duration: 0.22, ease: 'easeOut' }}
                className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[320px] h-[320px] z-[70] pointer-events-none"
              >
                <motion.div
                  ref={wheelRef}
                  style={{ rotate: smoothRotation }}
                  onPan={handlePan}
                  className="w-full h-full rounded-full border border-white/30 dark:border-slate-500/50 bg-white/70 dark:bg-slate-800/80 backdrop-blur-md shadow-[0_0_50px_rgba(0,0,0,0.3)] pointer-events-auto relative cursor-grab active:cursor-grabbing will-change-transform"
                >
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-20 h-20 rounded-full bg-slate-100 dark:bg-slate-700 border-4 border-slate-300 dark:border-slate-500 flex items-center justify-center shadow-inner z-10">
                    <button onClick={() => setIsMobileMenuOpen(false)} className="w-12 h-12 rounded-full bg-sky-500 flex items-center justify-center text-white font-black shadow-lg hover:bg-red-500 active:scale-95 transition-colors duration-300">✕</button>
                  </div>

                  {/* 🌟 手机端轮盘渲染：使用过滤后的 mobileNavLinks */}
                  {mobileNavLinks.map((link, index) => {
                    const isActive = pathname === link.href || pathname === `${link.href}/`;
                    // 🌟 角度计算也会基于过滤后的长度，保证图标自动均匀排布！
                    const angle = index * (360 / mobileNavLinks.length);

                    return (
                      <div
                        key={link.href}
                        className="absolute top-1/2 left-1/2 w-14 h-14 -ml-7 -mt-7 flex items-center justify-center"
                        style={{
                          transform: `rotate(${angle}deg) translateY(-115px) rotate(${-angle}deg)`
                        }}
                      >
                        <motion.div style={{ rotate: inverseRotation }} className="w-full h-full">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setIsMobileMenuOpen(false);
                              router.push(link.href);
                            }}
                            className={`flex items-center justify-center w-full h-full rounded-full transition-all duration-300 cursor-pointer ${
                              isActive 
                                ? 'bg-sky-500 text-white shadow-[0_0_15px_rgba(2,132,199,0.8)] scale-110' 
                                : 'bg-white/90 dark:bg-slate-800 text-slate-800 dark:text-slate-200 shadow-md hover:scale-110 border border-white/50 dark:border-slate-600'
                            }`}
                          >
                            <span className="text-[11px] font-black">{link.name}</span>
                          </button>
                        </motion.div>
                      </div>
                    );
                  })}
                </motion.div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}