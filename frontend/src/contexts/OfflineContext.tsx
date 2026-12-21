import React, { createContext, useContext, useEffect, useState } from 'react';

interface OfflineContextValue {
  isBrowserOnline: boolean;
  isSimulatedOffline: boolean;
  isOnline: boolean;
  toggleSimulatedOffline: () => void;
}

const OfflineContext = createContext<OfflineContextValue | undefined>(undefined);

/**
 * Tracks connectivity for the offline-first demo (design.md §6). Real browser
 * online/offline events are honored, and a manual "simulate offline" switch
 * is layered on top so the product can be demoed without physically
 * disconnecting a machine. Either source being "offline" puts the app in
 * offline mode.
 */
export function OfflineProvider({ children }: { children: React.ReactNode }) {
  const [isBrowserOnline, setIsBrowserOnline] = useState(navigator.onLine);
  const [isSimulatedOffline, setIsSimulatedOffline] = useState(false);

  useEffect(() => {
    const handleOnline = () => setIsBrowserOnline(true);
    const handleOffline = () => setIsBrowserOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const toggleSimulatedOffline = () => setIsSimulatedOffline((prev) => !prev);

  const isOnline = isBrowserOnline && !isSimulatedOffline;

  return (
    <OfflineContext.Provider value={{ isBrowserOnline, isSimulatedOffline, isOnline, toggleSimulatedOffline }}>
      {children}
    </OfflineContext.Provider>
  );
}

export function useOffline(): OfflineContextValue {
  const ctx = useContext(OfflineContext);
  if (!ctx) throw new Error('useOffline must be used within OfflineProvider');
  return ctx;
}
