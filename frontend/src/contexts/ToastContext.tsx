import React, { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, XCircle, Info, AlertTriangle, X } from 'lucide-react';
import type { Notification } from '../types';
import { makeId } from '../utils/id';

interface ToastContextValue {
  notify: (type: Notification['type'], message: string) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

const ICONS: Record<Notification['type'], React.ElementType> = {
  success: CheckCircle2,
  error: XCircle,
  info: Info,
  warning: AlertTriangle,
};

const STYLES: Record<Notification['type'], string> = {
  success: 'bg-white border-karmic-200 text-karmic-800',
  error: 'bg-white border-red-200 text-red-700',
  info: 'bg-white border-blue-200 text-blue-700',
  warning: 'bg-white border-amber-200 text-amber-800',
};

const ICON_COLOR: Record<Notification['type'], string> = {
  success: 'text-karmic-600',
  error: 'text-danger',
  info: 'text-info',
  warning: 'text-warning',
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Notification[]>([]);

  const notify = useCallback((type: Notification['type'], message: string) => {
    const id = makeId('toast');
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismiss = (id: string) => setToasts((prev) => prev.filter((t) => t.id !== id));

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 w-[min(92vw,360px)]">
        {toasts.map((t) => {
          const Icon = ICONS[t.type];
          return (
            <div
              key={t.id}
              className={`animate-slide-up flex items-start gap-3 rounded-xl border px-4 py-3 shadow-popover ${STYLES[t.type]}`}
              role="status"
            >
              <Icon size={18} className={`shrink-0 mt-0.5 ${ICON_COLOR[t.type]}`} />
              <p className="text-sm leading-snug flex-1">{t.message}</p>
              <button
                onClick={() => dismiss(t.id)}
                className="text-ink-400 hover:text-ink-600 shrink-0"
                aria-label="Dismiss notification"
              >
                <X size={15} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
