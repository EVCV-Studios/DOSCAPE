// Chooses the billing for this build, at runtime.

import { PreviewBilling, type Billing, type Ledger } from '../billing';
import { getItem, removeItem, setItem } from '../storage';
import type { Channel } from './channel';
import { NativeBilling } from './native';
import { nativeStorePlugin, type StorePlugin } from './nativePlugin';
import { NoBilling } from './none';
import { StripeBilling, type KeyValue } from './stripe';
import { Verifier, verifierFromEnv } from './verify';

export interface SelectOptions {
  channel: Channel;
  /** Dev and VITE_PREVIEW_BILLING=1 builds: the free preview. */
  preview?: boolean;
  ledger: Ledger;
  verifier?: Verifier;
  plugin?: StorePlugin | null;
  kv?: KeyValue;
  returnUrl?: () => string;
  redirect?: (url: string) => void;
}

const appKv: KeyValue = { get: getItem, set: setItem, remove: removeItem };

/** PreviewBilling for dev, NoBilling for Steam and itch, NativeBilling in the phone apps, StripeBilling on the web. */
export function selectBilling(o: SelectOptions): Billing {
  if (o.preview) return new PreviewBilling(o.ledger);
  const verifier = o.verifier ?? verifierFromEnv();
  switch (o.channel) {
    case 'steam':
    case 'itch':
      return new NoBilling(o.channel);
    case 'ios':
    case 'android':
      return new NativeBilling({
        plugin: o.plugin === undefined ? nativeStorePlugin() : o.plugin,
        platform: o.channel === 'ios' ? 'apple' : 'google',
        verifier,
        ledger: o.ledger,
      });
    case 'web':
    default:
      return new StripeBilling({
        verifier,
        ledger: o.ledger,
        kv: o.kv ?? appKv,
        returnUrl: o.returnUrl ?? (() => location.origin + location.pathname),
        redirect: o.redirect ?? ((url) => { checkoutWindow().location.assign(url); }),
      });
  }
}

export { NativeBilling, StripeBilling, NoBilling, Verifier };

/**
 * The window to send to Stripe's payment page. Normally this one; but when the
 * game is playing inside our own website's home page (the demo monitor frames
 * /play/), the whole tab, because Stripe's page refuses to open in a frame.
 * The return address is still /play/, so the player comes back to the game, full screen.
 */
function checkoutWindow(): Window {
  try {
    if (window.top && window.top !== window && window.top.location.origin === location.origin) return window.top;
  } catch {
    /* framed by another site: its location can't be read, stay in the frame */
  }
  return window;
}
