import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { TText } from './TText';

interface PWAInstallButtonProps {
  compact?: boolean;
  alwaysShowGuideFallback?: boolean;
}

export function PWAInstallButton({
  compact = false,
  alwaysShowGuideFallback = false,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`flex items-center gap-1.5 rounded-lg font-medium transition-colors whitespace-nowrap shrink-0 ${
          compact
            ? 'px-3 py-2 text-xs text-slate-700 bg-slate-100 hover:bg-slate-200'
            : 'px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800'
        }`}
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        <span><TText text="Install App" /></span>
      </button>
    );
  }

  if (isIOS || alwaysShowGuideFallback) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className={`flex items-center gap-1.5 rounded-lg font-medium transition-colors whitespace-nowrap shrink-0 ${
            compact
              ? 'px-3 py-2 text-xs text-slate-700 bg-slate-100 hover:bg-slate-200'
              : 'px-3.5 py-2 text-xs font-medium text-slate-800 bg-white hover:bg-slate-100 border border-slate-300'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
          <span><TText text={isIOS ? 'Install on iOS' : 'Install App'} /></span>
        </button>

        {showGuide && (
          <div
            className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-guide-title"
          >
            <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 id="pwa-install-guide-title" className="font-display text-base font-semibold text-slate-900">
                    <TText text="Install Priya Electricals App" />
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    <TText text="Install directly from your private link without any app store." />
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install instructions"
                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-3 text-xs text-slate-700 leading-relaxed">
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                  <p className="font-semibold text-slate-900">
                    <TText text="Android (Chrome / Edge)" />
                  </p>
                  <p className="mt-1">
                    <TText text="Open the shared app link in Chrome, tap the menu (⋮), and choose Install app or Add to Home screen." />
                  </p>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                  <p className="font-semibold text-slate-900">
                    <TText text="iPhone / iPad (Safari)" />
                  </p>
                  <p className="mt-1">
                    <TText text="Tap the Share icon at the bottom of Safari, scroll down, and tap Add to Home Screen." />
                  </p>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                  <p className="font-semibold text-slate-900">
                    <TText text="Windows / Mac (Chrome / Edge)" />
                  </p>
                  <p className="mt-1">
                    <TText text="Click the Install icon on the right side of the browser address bar to install Priya Electricals as a standalone desktop app." />
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
              >
                <TText text="Done" />
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
