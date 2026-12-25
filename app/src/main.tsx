import { createRoot } from 'react-dom/client';
import { App } from './App';
import { isSim, isTest } from './state/env';
import { isNative } from './state/native';
import { clock, store } from './state/store';
import { swarms } from './state/swarm';

if (isSim || isTest) (window as unknown as { __dayfly: object }).__dayfly = { store, clock, swarms };

void store.init().then(() => { if (store.get().phase === 'ready') void swarms.load(); });
createRoot(document.getElementById('root')!).render(<App />);

if ('serviceWorker' in navigator && import.meta.env.PROD && !isNative()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(async (r) => {
      await import('./video'); // the film maker loads on demand, but must be there offline
      const files = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.includes('/assets/'));
      r.active?.postMessage({ cache: files });
    }).catch((e) => console.debug('No offline mode here', e)); // some embedded browsers refuse; the app works without it
  });
}
