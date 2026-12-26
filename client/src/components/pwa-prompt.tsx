import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Download, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/auth.context';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

declare global {
  interface WindowEventMap {
    beforeinstallprompt: BeforeInstallPromptEvent;
  }
}

// Above the titles, between the pull-to-refresh spinner (centered) and the button at the right (Edit, the bell).
// Never in the way of a tap.
const indicator = 'pointer-events-none fixed inset-x-0 top-2 z-50 mx-auto flex max-w-[480px] justify-end pr-[76px]';

export function PWAPrompt() {
  const { user } = useAuth();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallPrompt, setShowInstallPrompt] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [showOnlineIndicator, setShowOnlineIndicator] = useState(false);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e: BeforeInstallPromptEvent) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowInstallPrompt(true);
    };

    const handleOnline = () => {
      setIsOnline(true);
      // Show online indicator briefly when coming back online
      setShowOnlineIndicator(true);
      setTimeout(() => {
        setShowOnlineIndicator(false);
      }, 3000); // Hide after 3 seconds
    };

    const handleOffline = () => {
      setIsOnline(false);
      // Note: Offline notification is handled by useOffline hook to avoid duplicates
    };

    // A new service worker took over the page. On a first visit that is the first one, not an update.
    const serviceWorker: ServiceWorkerContainer | undefined = navigator.serviceWorker;
    let controlled = !!serviceWorker?.controller;
    const handleControllerChange = () => {
      if (controlled) setUpdateAvailable(true);
      controlled = true;
    };
    serviceWorker?.addEventListener('controllerchange', handleControllerChange);

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      serviceWorker?.removeEventListener('controllerchange', handleControllerChange);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;

    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    
    if (outcome === 'accepted') {
      toast.success('App installed successfully!');
    }
    
    setDeferredPrompt(null);
    setShowInstallPrompt(false);
  };

  const handleUpdateClick = async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    if (registration?.waiting) {
      // Tell the waiting SW to skip waiting and become active,
      // then reload once it takes control.
      registration.waiting.postMessage({ type: 'SKIP_WAITING' });
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        () => window.location.reload(),
        { once: true }
      );
    } else {
      window.location.reload();
    }
  };

  const dismissInstallPrompt = () => {
    setShowInstallPrompt(false);
    setDeferredPrompt(null);
  };

  return (
    <>
      {/* Install Prompt */}
      {showInstallPrompt && !updateAvailable && (
        <Card className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-sm">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Download className="h-4 w-4" />
              Install Finance Tracker
            </CardTitle>
            <CardDescription className="text-xs">
              Install our app for a better experience with offline support.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2 pt-0">
            <Button onClick={handleInstallClick} size="sm" className="flex-1">
              Install
            </Button>
            <Button onClick={dismissInstallPrompt} variant="outline" size="sm">
              Later
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Update Available Prompt: above the tab bar and its + button. Under an open sheet (z-50), over a pushed page
          (z-45). index.css lets pages scroll clear of it. Not over the login form, which has no room for it. */}
      {updateAvailable && user && (
        <Card data-update-card className="fixed inset-x-4 bottom-[100px] z-[47] mx-auto max-w-sm flex-row items-center justify-between gap-4 px-4 py-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-sm">
              <RefreshCw className="h-4 w-4" />
              Update Available
            </CardTitle>
            <CardDescription className="text-xs">
              A new version is ready.
            </CardDescription>
          </div>
          <Button onClick={handleUpdateClick} className="h-11 shrink-0">
            Update Now
          </Button>
        </Card>
      )}

      {/* Offline Indicator */}
      {!isOnline && (
        <div className={indicator}>
          <Card className="bg-orange-50 border-orange-200 py-0">
            <CardContent className="flex items-center gap-2 p-3">
              <WifiOff className="h-4 w-4 text-orange-600" />
              <span className="text-xs text-orange-800">Offline</span>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Online Indicator (brief) */}
      {showOnlineIndicator && (
        <div className={`${indicator} animate-fade-in`}>
          <Card className="border-0 bg-card py-0 shadow-resting">
            <CardContent className="flex items-center gap-2 p-3">
              <Wifi className="h-4 w-4 text-income" />
              <span className="text-xs text-income">Online</span>
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}