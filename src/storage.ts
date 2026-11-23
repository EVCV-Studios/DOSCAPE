// Key/value storage that survives on phones.
// In the apps we use Capacitor Preferences (iOS UserDefaults / Android
// SharedPreferences), which the system doesn't clear the way it can clear a
// web view's localStorage. In the browser we use localStorage. Writes go to
// both, so nothing is lost if one of them is missing.

import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

const native = Capacitor.isNativePlatform();

export async function getItem(key: string): Promise<string | null> {
  let local: string | null = null;
  try { local = localStorage.getItem(key); } catch { /* private mode */ }
  if (!native) return local;
  try {
    const { value } = await Preferences.get({ key });
    return value ?? local;
  } catch { return local; }
}

export function setItem(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* private mode */ }
  if (native) void Preferences.set({ key, value }).catch(() => {});
}

export function removeItem(key: string) {
  try { localStorage.removeItem(key); } catch { /* private mode */ }
  if (native) void Preferences.remove({ key }).catch(() => {});
}
