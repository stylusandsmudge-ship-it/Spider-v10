import React, { useEffect, useState } from "react";
import { Download, Smartphone, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

interface PWAInstallButtonProps {
  accentHex?: string;
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  accentHex = "#E62429",
  compact = false,
}) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? "inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-white/15 bg-[#12151C] px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:border-white/30"
            : "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 whitespace-nowrap"
        }
        style={compact ? undefined : { backgroundColor: accentHex }}
      >
        {deferredPrompt ? (
          <Download className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <Smartphone className="h-3.5 w-3.5 shrink-0" />
        )}
        {deferredPrompt ? "Install App" : "Install on Phone"}
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0D0F14] p-5 text-[#E6E9EF] shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-display text-lg font-semibold text-white">
                {isIOS ? "Install on iPhone / iPad" : "Install SPIDER V10 on Android"}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-md p-1 text-[#8E95A4] hover:text-white"
                aria-label="Close install guide"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-3 space-y-2 text-xs leading-relaxed text-[#C7CCD6]">
                <li>1. Open this app directly in Safari.</li>
                <li>2. Tap the <strong>Share</strong> icon in the browser toolbar.</li>
                <li>3. Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>4. Launch SPIDER V10 full-screen with its app icon.</li>
              </ol>
            ) : (
              <div className="mt-3 space-y-2.5 text-xs leading-relaxed text-[#C7CCD6]">
                <p>
                  <strong>Instant install (no APK needed):</strong> Open this app&apos;s shared link directly in Chrome on Android, tap the menu (⋮), and select <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </p>
                <p>
                  <strong>Need an actual .apk file?</strong> Open the <strong>Desktop</strong> tab inside SPIDER V10 to download the Android APK Build Kit (PWABuilder, GitHub Actions workflow, and Capacitor config).
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full rounded-lg border border-white/15 bg-[#161922] py-2 text-xs font-medium text-white hover:border-white/30"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
