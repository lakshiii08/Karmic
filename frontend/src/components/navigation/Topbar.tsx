import { Menu } from 'lucide-react';
import ConnectivityBadge from './ConnectivityBadge';
import Avatar from '../common/Avatar';
import { useAuth } from '../../contexts/AuthContext';

export default function Topbar({ onMenuClick, title }: { onMenuClick: () => void; title?: string }) {
  const { user } = useAuth();

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-ink-100 bg-white/90 backdrop-blur px-4 py-3 md:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onMenuClick}
          className="md:hidden rounded-lg p-1.5 text-ink-500 hover:bg-ink-100"
          aria-label="Open menu"
        >
          <Menu size={20} />
        </button>
        {title && <h2 className="text-sm font-semibold text-ink-800 truncate">{title}</h2>}
      </div>
      <div className="flex items-center gap-3">
        <ConnectivityBadge />
        {user && <Avatar name={user.name} color={user.avatarColor} size={30} />}
      </div>
    </header>
  );
}
