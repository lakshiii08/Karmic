import { WifiOff } from 'lucide-react';
import { useOffline } from '../../contexts/OfflineContext';

export default function OfflineBanner() {
  const { isOnline } = useOffline();
  if (isOnline) return null;

  return (
    <div className="flex items-center gap-2 bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs md:text-sm text-amber-800 animate-fade-in">
      <WifiOff size={14} className="shrink-0" />
      <span>
        You're offline. New entries are saved to this device and queued for sync — nothing is sent anywhere until
        you're back online.
      </span>
    </div>
  );
}
