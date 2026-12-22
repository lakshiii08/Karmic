import { NavLink } from 'react-router-dom';
import type { NavItem } from '../../routes/navConfig';

// Up to this many destinations fit on a 320px-wide phone with short labels.
const MAX_BAR_ITEMS = 6;

export default function MobileBottomNav({ items }: { items: NavItem[] }) {
  // A role with more destinations than fit keeps its first five here; the rest
  // stay reachable from the menu drawer in the top bar.
  const visible = items.length <= MAX_BAR_ITEMS ? items : items.slice(0, 5);
  return (
    <nav
      aria-label="Primary"
      className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-ink-100 bg-white/95 backdrop-blur px-1 py-1.5 flex justify-around"
    >
      {visible.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.end}
            aria-label={item.label}
            className={({ isActive }) =>
              `flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg px-0.5 py-1.5 text-[10px] font-medium ${
                isActive ? 'text-karmic-700' : 'text-ink-400'
              }`
            }
          >
            <Icon size={19} />
            <span className="max-w-full truncate">{item.shortLabel ?? item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
