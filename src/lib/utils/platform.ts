const isMac = /Mac/i.test(navigator.userAgent);

/** Returns "Cmd" on macOS, "Ctrl" everywhere else. */
export function getModifierKey(): string {
  return isMac ? 'Cmd' : 'Ctrl';
}
