import { useSyncExternalStore } from 'react';
import { Banner } from '../ui';

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/** Strip across the top of the page while the browser is offline. */
export function OfflineBanner() {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;
  return (
    <Banner title="Sem conexão" className="offline-banner">
      Tentando reconectar. O que você mudar na ficha é enviado quando a conexão voltar.
    </Banner>
  );
}
