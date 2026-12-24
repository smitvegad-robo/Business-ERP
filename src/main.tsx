import {createRoot} from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { applyThemeToDocument, getStoredTheme } from './utils/theme';

applyThemeToDocument(getStoredTheme());

const isNativeCapacitor =
  typeof window !== 'undefined' &&
  (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
    .Capacitor?.isNativePlatform?.() === true;

if (
  typeof window !== 'undefined' &&
  !isNativeCapacitor &&
  (window.location.protocol === 'https:' || window.location.protocol === 'http:') &&
  'serviceWorker' in navigator
) {
  if (import.meta.env.PROD) {
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        void updateSW(true);
      },
    });
  } else {
    void navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const registration of registrations) {
        void registration.unregister();
      }
    });
  }
}

createRoot(document.getElementById('root')!).render(<App />);
