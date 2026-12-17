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
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      void updateSW(true);
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
