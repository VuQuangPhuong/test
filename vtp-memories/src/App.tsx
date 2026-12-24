import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { mode, switchMode } from '@/data/db';
import { loadLib, useLib } from '@/data/lib';
import { canEdit, purgeRemote, startCloud, useCloud, useRole } from '@/data/cloud';
import { purgeTrash } from '@/data/repo';
import { seedDemo } from '@/demo/seed';
import { startFolderSync, syncFolders, useFolders } from '@/data/folderSync';
import { startPub, updatePub, usePub } from '@/data/publicFolder';
import { startAutoPublish } from '@/data/vshare';
import { usePwa } from './pwa';
import { usePrefs } from './ui/prefs';
import { Logo, Mark } from './ui/Logo';
import { Icon } from './ui/icons';
import { Btn, toast, UiHost } from './ui/kit';
import { PlayerHost } from './ui/player';
import { LightboxHost } from './ui/Lightbox';
import { Home } from './pages/Home';
import { Albums } from './pages/Albums';
import { AlbumPage } from './pages/Album';
import { Timeline } from './pages/Timeline';

const Add = lazy(() => import('./pages/Add')), Studio = lazy(() => import('./studio/Studio')), Inspire = lazy(() => import('./pages/Inspire')), ChildPage = lazy(() => import('./pages/Child')), Me = lazy(() => import('./pages/Me'));
const Shared = lazy(() => import('./pages/Shared')), Tv = lazy(() => import('./pages/Tv')), Remote = lazy(() => import('./pages/Remote')), CinemaSetup = lazy(() => import('./pages/CinemaSetup')), Looks = lazy(() => import('./pages/Looks')), Search = lazy(() => import('./pages/Search')), YearPage = lazy(() => import('./pages/Year')), Compare = lazy(() => import('./pages/Compare')), MapPage = lazy(() => import('./pages/Places'));
const Welcome = lazy(() => import('./pages/Welcome')), Guide = lazy(() => import('./pages/Guide'));

export const Wait = ({ text = 'Đang mở…' }: { text?: string }) => <div className="grid min-h-[60dvh] place-content-center justify-items-center gap-4 text-soft" role="status"><Mark size={60} /><hr className="thread stitch w-32" />{text}</div>;

export function App() {
  const loc = useLocation();
  const outside = /^\/(s\/|tv)/.test(loc.pathname);
  // Khách xem qua đường link không đụng tới kho dữ liệu của gia đình trên máy này.
  return <><UiHost />{outside ? <Suspense fallback={<Wait />}><Routes><Route path="/s/:token" element={<Shared />} /><Route path="/tv" element={<Tv />} /></Routes></Suspense> : <Family />}</>;
}

function Family() {
  const ready = useLib((s) => s.ready), albums = useLib((s) => s.albums), photos = useLib((s) => s.photos);
  const cloud = useCloud(), role = useRole(), loc = useLocation();
  const [seed, setSeed] = useState<{ d: number; t: number } | null>(null);
  useEffect(() => {
    void (async () => {
      await loadLib();
      if (mode === 'demo') { setSeed({ d: 0, t: 1 }); await seedDemo((d, t) => setSeed({ d, t })); setSeed(null); }
      startCloud();
      void purgeTrash(); setTimeout(() => void purgeRemote().catch(() => {}), 20_000);
      if (mode === 'real') { void navigator.storage?.persist?.(); startAutoPublish(); }
    })();
  }, []);
  useEffect(() => { scrollTo(0, 0); }, [loc.pathname]);
  if (seed) return <Wait text={`Đang vẽ album minh họa… ${seed.d}/${seed.t}`} />;
  if (!ready || !cloud.ready) return <Wait />;
  const empty = mode === 'real' && !albums.length && !photos.length && !cloud.member && !localStorage.getItem('vtp.welcomed');
  const locked = mode === 'real' && role === 'guest';
  if (empty || locked) return <Suspense fallback={<Wait />}><Welcome locked={locked} /></Suspense>;
  const immersive = /^\/studio/.test(loc.pathname);
  return (
    <>
      <a href="#noi-dung" className="btn btn-fill skip" onClick={(e) => { e.preventDefault(); document.getElementById('noi-dung')?.focus(); }}>Tới nội dung chính</a>
      {canEdit(role) && <FolderWatch />}
      {!immersive && <Nav edit={canEdit(role)} home={loc.pathname === '/'} />}
      <main id="noi-dung" tabIndex={-1} className="outline-none">
        <Suspense fallback={<Wait />}>
          <Routes>
            <Route path="/" element={<Home />} /><Route path="/album" element={<Albums />} /><Route path="/album/:id" element={<AlbumPage />} /><Route path="/dong-thoi-gian" element={<Timeline />} />
            {canEdit(role) && <><Route path="/them" element={<Add key={loc.search} />} /><Route path="/studio/:id" element={<Studio />} /></>}
            <Route path="/sang-tao" element={<Inspire />} /><Route path="/con" element={<ChildPage />} /><Route path="/con/:id" element={<ChildPage />} /><Route path="/ca-nhan/*" element={<Me />} /><Route path="/trinh-chieu" element={<CinemaSetup />} /><Route path="/giao-dien" element={<Looks />} /><Route path="/tim" element={<Search />} /><Route path="/nam/:y" element={<YearPage />} /><Route path="/so-sanh" element={<Compare />} /><Route path="/noi-da-qua" element={<MapPage />} /><Route path="/huong-dan" element={<Guide />} /><Route path="/dieu-khien/:ch" element={<Remote />} />
            <Route path="*" element={<div className="wrap page-pad"><h1 className="text-4xl">Không có trang này</h1><p className="py-4"><Link className="underline" to="/">Về trang chủ</Link></p></div>} />
          </Routes>
        </Suspense>
      </main>
      <LightboxHost /><PlayerHost />
    </>
  );
}

/** Theo dõi thư mục máy tính. Trình duyệt quên quyền sau khi đóng thì mời bấm một lần. */
function FolderWatch() {
  const { ask, busy, done, total } = useFolders(), pub = usePub(), [hide, setHide] = useState(false), [hide2, setHide2] = useState(false);
  useEffect(() => { if (mode === 'real') { startFolderSync((r) => toast(`Đã tự thêm ${r.added} ảnh mới từ thư mục`)); startPub(() => toast('Đã tự cập nhật album trong thư mục chia sẻ')); } }, []);
  if (busy) return <div role="status" className="fixed bottom-[calc(var(--nav)+12px)] left-4 z-40 rounded-full border border-line bg-paper px-5 py-2 shadow-lg">Đang xếp ảnh từ “{busy}” {done}/{total}</div>;
  if (pub.busy) return <div role="status" className="fixed bottom-[calc(var(--nav)+12px)] left-4 z-40 rounded-full border border-line bg-paper px-5 py-2 shadow-lg">Đang cập nhật PDF “{pub.busy.title}” {pub.busy.d}/{pub.busy.t}</div>;
  if ((!ask.length || hide) && pub.ask && pub.cfg && !hide2) return <div className="fixed inset-x-3 bottom-[calc(var(--nav)+12px)] z-40 mx-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-3 rounded-2xl border border-line bg-paper px-5 py-3 shadow-lg"><span>Cho phép ghi vào “{pub.cfg.name}” để album chia sẻ luôn mới.</span><Btn sm kind="fill" onClick={async () => { const n = await updatePub(true); if (n) toast('Thư mục chia sẻ đã cập nhật'); }}>Cho phép</Btn><Btn sm kind="ghost" onClick={() => setHide2(true)}>Để sau</Btn></div>;
  if (!ask.length || hide) return null;
  return <div className="fixed inset-x-3 bottom-[calc(var(--nav)+12px)] z-40 mx-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-3 rounded-2xl border border-line bg-paper px-5 py-3 shadow-lg"><span>Cho phép đọc “{ask.map((f) => f.name).join('”, “')}” để tự thêm ảnh mới.</span><Btn sm kind="fill" onClick={async () => { const r = await syncFolders(true); if (r) toast(r.added ? `Đã thêm ${r.added} ảnh mới` : 'Không có ảnh mới'); }}>Cho phép và cập nhật</Btn><Btn sm kind="ghost" onClick={() => setHide(true)}>Để sau</Btn></div>;
}
const LINKS = [['/', 'Trang chủ'], ['/album', 'Album'], ['/dong-thoi-gian', 'Dòng thời gian'], ['/con', 'Hành trình của con'], ['/sang-tao', 'Góc sáng tạo']] as const;
function Nav({ edit, home }: { edit: boolean; home: boolean }) {
  const skin = usePrefs((s) => s.skin), over = home && skin !== 'scrap', [solid, setSolid] = useState(!over);
  const cloud = useCloud(), update = usePwa((s) => s.update), nav = useNavigate();
  useEffect(() => { const f = () => setSolid(!over || scrollY > innerHeight * 0.55); f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f); }, [over]);
  useEffect(() => { const q = matchMedia('(max-width: 819px)'); const f = () => document.documentElement.style.setProperty('--nav', q.matches ? '70px' : '0px'); f(); q.addEventListener('change', f); return () => { q.removeEventListener('change', f); document.documentElement.style.setProperty('--nav', '0px'); }; }, []);
  const tone = solid ? 'bg-bg/95 text-ink border-line' : 'text-[#FFFDF9] border-transparent';
  const tabs: [string, string, string][] = [['/', 'home', 'Trang chủ'], ['/album', 'book', 'Album'], ...(edit ? [['/them', 'plus', 'Thêm ảnh'] as [string, string, string]] : []), ['/dong-thoi-gian', 'time', 'Thời gian'], ['/ca-nhan', 'user', 'Cá nhân']];
  return (
    <>
      <header className={`${home ? 'fixed' : 'sticky'} inset-x-0 top-0 z-40 border-b transition-colors duration-300 ${tone}`} style={{ ['--bg' as string]: solid ? undefined : '#3a2a20' }}>
        {!solid && <div className="absolute inset-0 -z-10 h-28 bg-gradient-to-b from-black/45 to-transparent" />}
        {mode === 'demo' && <div className="flex flex-wrap items-center justify-center gap-x-4 bg-[#3A2E27] px-3 py-1.5 text-center text-sm text-[#FFFDF9]"><span><span className="max-sm:hidden">Bạn đang xem dữ liệu minh họa. Ảnh thật được cất ở kho riêng.</span><span className="sm:hidden">Dữ liệu minh họa</span></span><button className="font-semibold underline underline-offset-4" onClick={() => switchMode('real')}>Về album của nhà mình</button></div>}
        <div className="wrap flex h-16 items-center justify-between gap-4">
          <Link to="/" aria-label="VTP Memories, về trang chủ"><Logo compact /></Link>
          <nav aria-label="Chính" className="hidden items-center gap-1 min-[820px]:flex">{LINKS.map(([to, t]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `relative px-3 py-2 text-[.97rem] ${isActive ? 'after:absolute after:inset-x-3 after:bottom-0.5 after:h-[2.5px] after:content-[""] after:[background:repeating-linear-gradient(90deg,var(--thread)_0_7px,transparent_7px_12px)]' : 'opacity-85 hover:opacity-100'}`}>{t}</NavLink>)}</nav>
          <div className="flex items-center gap-1">
            {cloud.member && cloud.phase !== 'idle' && <Link to="/ca-nhan/dong-bo" className="hidden text-sm sm:block">{{ syncing: 'Đang đồng bộ…', offline: 'Ngoại tuyến', error: 'Lỗi đồng bộ', off: '', idle: '' }[cloud.phase]}</Link>}
            <Link to="/tim" className="icon-btn" aria-label="Tìm kiếm"><Icon n="search" /></Link>
            {edit && <button className="btn btn-sm hidden border-current/40 min-[820px]:inline-flex" onClick={() => nav('/them')}><Icon n="plus" size={18} />Thêm ảnh</button>}
            <Link to="/ca-nhan" className="icon-btn hidden min-[820px]:grid" aria-label="Cá nhân"><Icon n="user" /></Link>
          </div>
        </div>
      </header>
      {update && <div className="fixed inset-x-0 bottom-[calc(var(--nav)+12px)] z-50 mx-auto flex w-fit items-center gap-3 rounded-full border border-line bg-paper px-5 py-2 shadow-lg">Có phiên bản mới.<Btn sm kind="fill" onClick={update}>Cập nhật</Btn></div>}
      <nav aria-label="Thanh dưới" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] min-[820px]:hidden">
        <div className="mx-auto grid h-[70px] max-w-md items-center" style={{ gridTemplateColumns: `repeat(${tabs.length},1fr)` }}>
          {tabs.map(([to, ic, t]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `grid justify-items-center gap-0.5 whitespace-nowrap text-[12px] leading-tight ${isActive ? 'text-ink font-semibold' : 'text-soft'}`}>{ic === 'plus' ? <span className="-mt-3 grid h-[34px] w-[34px] place-items-center rounded-full bg-fill text-onfill"><Icon n="plus" size={20} /></span> : <Icon n={ic} />}<span>{t}</span></NavLink>)}
        </div>
      </nav>
    </>
  );
}
