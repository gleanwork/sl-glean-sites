import { useToastStore, type ToastVariant } from '@/lib/store/toast-store';
import { X, AlertTriangle, CheckCircle, Info, AlertOctagon } from 'lucide-react';

const VARIANT_STYLES: Record<ToastVariant, { bg: string; icon: typeof Info }> = {
  info: { bg: 'bg-blue-50 dark:bg-blue-900/40 border-blue-200 dark:border-blue-800', icon: Info },
  success: { bg: 'bg-green-50 dark:bg-green-900/40 border-green-200 dark:border-green-800', icon: CheckCircle },
  warning: { bg: 'bg-amber-50 dark:bg-amber-900/40 border-amber-200 dark:border-amber-800', icon: AlertTriangle },
  error: { bg: 'bg-red-50 dark:bg-red-900/40 border-red-200 dark:border-red-800', icon: AlertOctagon },
};

const ICON_COLORS: Record<ToastVariant, string> = {
  info: 'text-blue-600 dark:text-blue-400',
  success: 'text-green-600 dark:text-green-400',
  warning: 'text-amber-600 dark:text-amber-400',
  error: 'text-red-600 dark:text-red-400',
};

export default function ToastContainer() {
  const { toasts, dismissToast } = useToastStore();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
      {toasts.map((toast) => {
        const style = VARIANT_STYLES[toast.variant];
        const Icon = style.icon;
        return (
          <div
            key={toast.id}
            className={`flex items-start gap-3 rounded-lg border p-3 shadow-lg animate-in slide-in-from-right ${style.bg}`}
          >
            <Icon className={`h-5 w-5 mt-0.5 shrink-0 ${ICON_COLORS[toast.variant]}`} />
            <p className="flex-1 text-sm text-primary">{toast.message}</p>
            <button
              onClick={() => dismissToast(toast.id)}
              className="shrink-0 text-secondary hover:text-primary"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
