import { NavLink } from 'react-router-dom';
import type { NavItem } from '../../routes/navConfig';

export default function MobileBottomNav({ items }: { items: NavItem[] }) {
  const visible = items.slice(0, 5);
  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-ink-100 bg-white/95 backdrop-blur px-1 py-1.5 flex justify-around">
      {visible.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.end}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 rounded-lg px-2 py-1.5 text-[10px] font-medium flex-1 ${
                isActive ? 'text-karmic-700' : 'text-ink-400'
              }`
            }
          >
            <Icon size={19} />
            <span className="truncate max-w-[64px]">{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
