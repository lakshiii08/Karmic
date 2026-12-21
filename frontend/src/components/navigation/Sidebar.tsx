import { NavLink } from 'react-router-dom';
import { X, LogOut } from 'lucide-react';
import type { NavItem } from '../../routes/navConfig';
import { useAuth } from '../../contexts/AuthContext';
import Avatar from '../common/Avatar';

interface SidebarProps {
  items: NavItem[];
  roleLabel: string;
  isOpen: boolean;
  onClose: () => void;
}

export default function Sidebar({ items, roleLabel, isOpen, onClose }: SidebarProps) {
  const { user, logout } = useAuth();

  const content = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 pt-5 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="rounded-lg bg-karmic-900 p-1.5">
            <svg width="18" height="18" viewBox="0 0 48 48" fill="none">
              <path d="M14 12v24M14 24l12-12M14 24l12 12" stroke="#FFBD4F" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div>
            <p className="text-sm font-bold text-ink-900 leading-none">KARMIC</p>
            <p className="text-[11px] text-ink-400 mt-0.5">{roleLabel}</p>
          </div>
        </div>
        <button onClick={onClose} className="md:hidden text-ink-400 hover:text-ink-700 p-1" aria-label="Close menu">
          <X size={18} />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-2 scrollbar-thin">
        <ul className="space-y-0.5">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  end={item.end}
                  onClick={onClose}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      isActive ? 'bg-karmic-50 text-karmic-800' : 'text-ink-600 hover:bg-ink-50 hover:text-ink-900'
                    }`
                  }
                >
                  <Icon size={17} className="shrink-0" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>

      {user && (
        <div className="border-t border-ink-100 p-3">
          <div className="flex items-center gap-2.5 rounded-lg px-2 py-2">
            <Avatar name={user.name} color={user.avatarColor} size={34} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-ink-900 truncate">{user.name}</p>
              <p className="text-xs text-ink-400 truncate">{user.phone}</p>
            </div>
            <button
              onClick={logout}
              title="Log out"
              className="shrink-0 rounded-lg p-1.5 text-ink-400 hover:bg-ink-100 hover:text-danger"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col border-r border-ink-100 bg-white shrink-0">
        {content}
      </aside>

      {/* Mobile drawer */}
      {isOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-ink-950/50" onClick={onClose} aria-hidden />
          <aside className="absolute left-0 top-0 h-full w-72 bg-white shadow-popover animate-slide-up">{content}</aside>
        </div>
      )}
    </>
  );
}
