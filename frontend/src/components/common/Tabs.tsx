export interface TabItem {
  key: string;
  label: string;
  count?: number;
}

export default function Tabs({
  items,
  active,
  onChange,
}: {
  items: TabItem[];
  active: string;
  onChange: (key: string) => void;
}) {
  return (
    <div className="flex gap-1 border-b border-ink-200 overflow-x-auto scrollbar-thin" role="tablist">
      {items.map((item) => {
        const isActive = item.key === active;
        return (
          <button
            key={item.key}
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(item.key)}
            className={`relative shrink-0 px-3 sm:px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
              isActive ? 'text-karmic-700' : 'text-ink-500 hover:text-ink-700'
            }`}
          >
            {item.label}
            {item.count !== undefined && (
              <span
                className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[11px] ${
                  isActive ? 'bg-karmic-100 text-karmic-700' : 'bg-ink-100 text-ink-500'
                }`}
              >
                {item.count}
              </span>
            )}
            {isActive && <span className="absolute left-0 right-0 -bottom-px h-0.5 bg-karmic-600 rounded-full" />}
          </button>
        );
      })}
    </div>
  );
}
