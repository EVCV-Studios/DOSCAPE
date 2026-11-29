// Which build this is. Set VITE_CHANNEL when building the web, Steam and itch.io
// versions; inside the iOS and Android apps the platform decides (so a store app can
// never be built to sell through the wrong door).

import { Capacitor } from '@capacitor/core';

export type Channel = 'ios' | 'android' | 'web' | 'steam' | 'itch';

const CHANNELS: readonly string[] = ['ios', 'android', 'web', 'steam', 'itch'];

/** `env` is VITE_CHANNEL; `nativePlatform` is Capacitor's platform ('ios', 'android' or 'web'). */
export function resolveChannel(env: string | undefined, nativePlatform: string): Channel {
  if (nativePlatform === 'ios' || nativePlatform === 'android') return nativePlatform;
  const e = (env ?? '').trim().toLowerCase();
  return CHANNELS.includes(e) ? (e as Channel) : 'web';
}

export const CHANNEL: Channel = resolveChannel(import.meta.env.VITE_CHANNEL, Capacitor.getPlatform());

/** Hint packs are sold on phones and the web only. */
export const sellsHere = (p: { mobileWebOnly?: boolean }, channel: string = CHANNEL) =>
  !p.mobileWebOnly || ['web', 'ios', 'android'].includes(channel);

/** The Steam and itch.io builds sell nothing in the game: disks, packs and cosmetics are DLC on the store page. */
export const isStorefrontChannel = (channel: string = CHANNEL) => channel === 'steam' || channel === 'itch';
