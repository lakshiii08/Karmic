import { Wifi, WifiOff } from 'lucide-react';
import { useOffline } from '../../contexts/OfflineContext';

export default function ConnectivityBadge({ compact = false }: { compact?: boolean }) {
  const { isOnline, toggleSimulatedOffline, isSimulatedOffline } = useOffline();

  return (
    <button
      onClick={toggleSimulatedOffline}
      title={isSimulatedOffline ? 'Click to simulate back online' : 'Click to simulate going offline'}
      className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
        isOnline
          ? 'border-karmic-200 bg-karmic-50 text-karmic-700 hover:bg-karmic-100'
          : 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'
      }`}
    >
      {isOnline ? (
        <Wifi size={13} className={compact ? '' : ''} />
      ) : (
        <WifiOff size={13} className="animate-pulse-dot" />
      )}
      {!compact && <span>{isOnline ? 'Online' : 'Offline'}</span>}
    </button>
  );
}
