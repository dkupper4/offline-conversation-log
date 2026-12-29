import { useSyncExternalStore } from 'react';

// Demo only: lets the app act offline while the browser still has a connection.
// It resets when the page reloads. Real airplane mode doesn't depend on this.
let active = false;
const listeners = new Set<() => void>();

export const isWorkingOffline = () => active;

export function setWorkOffline(value: boolean): void {
  active = value;
  listeners.forEach((notify) => notify());
}

export function useWorkOffline(): boolean {
  return useSyncExternalStore((notify) => {
    listeners.add(notify);
    return () => listeners.delete(notify);
  }, isWorkingOffline);
}
