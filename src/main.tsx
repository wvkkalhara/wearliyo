import '@fontsource/hedvig-letters-serif/latin-400.css';
import '@fontsource/hedvig-letters-serif/latin-ext-400.css';
import '@fontsource-variable/figtree/wght.css';
import './styles/app.css';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { api } from './lib/api';
import { getMatch, settle } from './lib/match';
import { applyConsent, restoreSession } from './lib/session';
import { getState, loadLocal, loadProducts, setState, toast } from './lib/store';
import { startSync } from './lib/syncQueue';
import { startWeather } from './lib/weather';
import type { PublicProduct } from './shared/schemas';

// The Worker places product data in the page, so shop pages draw without waiting for a request.
const edge = document.getElementById('edge-data')?.textContent;
if (edge) {
  const data = JSON.parse(edge) as { products?: PublicProduct[]; product?: PublicProduct };
  if (data.products) setState({ products: data.products, productsLoaded: true });
  else if (data.product) setState({ products: [data.product] });
}
settle();
createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);

void (async () => {
  await loadLocal();
  settle();
  startSync();
  // Late weather never replaces an outfit the person has already shuffled.
  void startWeather().then(() => getMatch().spin === 0 && getMatch().locks.length === 0 && settle());
  if (!edge || !getState().productsLoaded) void loadProducts();
  await api.bootstrap().then(
    (boot) => setState({ boot }),
    () => undefined,
  );
  await restoreSession();
  setState({ sessionReady: true });
  if (getState().prefs.analyticsConsent === 'granted') void applyConsent(true);
})();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', async () => {
    const { Workbox } = await import('workbox-window');
    const wb = new Workbox('/sw.js');
    wb.addEventListener('waiting', () => {
      toast('A new version is ready.', { label: 'Refresh', run: () => (wb.addEventListener('controlling', () => location.reload()), wb.messageSkipWaiting()) }, true);
    });
    void wb.register();
  });
}
