import { ApiError } from '@/lib/api/client';
import { useToastStore } from './toast-store';

let lastAuthToastMs = 0;
const AUTH_TOAST_COOLDOWN = 10_000;

export function notifyApiError(action: string, err: unknown) {
  if (err instanceof ApiError && err.isAuth) {
    if (Date.now() - lastAuthToastMs < AUTH_TOAST_COOLDOWN) return;
    lastAuthToastMs = Date.now();
    useToastStore.getState().addToast('Session expired — please refresh the page or sign in again.', 'warning');
    return;
  }
  useToastStore.getState().addToast(`Failed to ${action}. Changes saved locally.`, 'warning');
  if (import.meta.env.DEV) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`API ${action} failed:`, msg);
  }
}
