import { useEffect } from "react";

/**
 * Lock body scroll when `active` is true.
 * Restores the previous overflow value on cleanup.
 */
export function useScrollLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [active]);
}
