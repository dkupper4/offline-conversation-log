import { useRegisterSW } from 'virtual:pwa-register/react';
import { useStrings } from './i18n';

/**
 * Says when the app is ready to open offline, and offers new versions.
 * Hidden while a form is open, because updating reloads the page.
 */
export function AppStatus({ hidden }: { hidden: boolean }) {
  const t = useStrings();
  const {
    offlineReady: [offlineReady],
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError: (error) => console.error('Offline setup failed', error),
  });

  return (
    <div role="status">
      {!hidden && needRefresh && (
        <div className="notice">
          <span>{t.updateReady}</span>
          <button type="button" onClick={() => void updateServiceWorker(true)}>
            {t.update}
          </button>
        </div>
      )}
      {!hidden && offlineReady && !needRefresh && <p className="notice">{t.offlineReady}</p>}
    </div>
  );
}
