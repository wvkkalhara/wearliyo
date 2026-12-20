import { Component, Suspense, useEffect, type ReactNode } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { Consent } from './components/Consent';
import { Welcome, useWelcome } from './components/Welcome';
import { Empty, Go, Loading, Toasts, useDesktop, usePage } from './components/ui';
import { registerWebMcp } from './lib/webmcp';
import { useApp } from './lib/store';
import { paintTheme } from './lib/theme';
import { routes } from './routes';
import { DesktopShell } from './shells/DesktopShell';
import { MobileShell } from './shells/MobileShell';

class Guard extends Component<{ children: ReactNode; at: string }, { error: Error | null; at: string }> {
  state = { error: null as Error | null, at: this.props.at };
  static getDerivedStateFromError = (error: Error) => ({ error });
  static getDerivedStateFromProps = (p: { at: string }, s: { at: string }) => (p.at === s.at ? null : { at: p.at, error: null });
  componentDidCatch(e: Error) {
    console.error(e);
  }
  render() {
    if (!this.state.error) return this.props.children;
    const missing = /import|fetch|load/i.test(this.state.error.message);
    return (
      <Empty
        title={missing ? 'This page did not load' : 'This page stopped working'}
        action={
          <button type="button" className="btn btn-main" onClick={() => location.reload()}>
            Reload
          </button>
        }
      >
        {missing ? 'Check your connection and reload. A new version may have just been released.' : 'Your wardrobe is safe on this device. Reload to carry on.'}
      </Empty>
    );
  }
}

function NotFound() {
  usePage('Page not found');
  return (
    <Empty title="There is no page here" action={<Go to="/" className="btn btn-main">Go to the start</Go>}>
      The link may be old, or the piece may have been retired.
    </Empty>
  );
}

export function App() {
  const desktop = useDesktop();
  const { pathname } = useLocation();
  const go = useNavigate();
  const pad = useApp((s) => s.prefs.padTheme);
  const theme = useApp((s) => s.prefs.theme);
  useEffect(() => registerWebMcp((p) => void go(p)), []);
  useEffect(() => {
    // Newer browsers return a promise here, which must not reach React as a cleanup.
    void window.scrollTo(0, 0);
  }, [pathname]);
  useEffect(() => {
    document.documentElement.dataset.pad = pad;
  }, [pad]);
  useEffect(() => paintTheme(theme), [theme]);
  const welcome = useWelcome(pathname);
  const Shell = desktop ? DesktopShell : MobileShell;
  return (
    <>
      <div inert={welcome.open} className="contents">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-60 focus:rounded-lg focus:bg-ink focus:px-4 focus:py-3 focus:text-canvas">
        Skip to content
      </a>
      <Shell>
        <Guard at={pathname}>
          <Suspense fallback={<Loading />}>
            <Routes>
              {routes.map(({ path, Page }) => (
                <Route key={path} path={path} element={<Page />} />
              ))}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </Guard>
      </Shell>
      {!welcome.open && <Consent />}
      </div>
      {welcome.open && <Welcome onDone={welcome.close} />}
      <Toasts />
    </>
  );
}
