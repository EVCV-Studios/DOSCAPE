// NoBilling: the Steam and itch.io builds. Nothing is sold inside the game there:
// story disks, game packs and cosmetics are DLC on the store page, and the Steam and
// itch.io rules do not allow consumables, so the hint packs are not offered at all.
// The shop hides its purchase buttons and says where to buy.

import type { Billing, PurchaseResult } from '../billing';
import type { Restored } from '../entitlements';

export type Storefront = 'steam' | 'itch';

/** Where to point the player: "Buy on the Steam page". */
export const storefrontName = (s: Storefront) => (s === 'steam' ? 'Steam' : 'itch.io');

/**
 * STUB: the Steam SDK is not integrated yet (out of scope for this change).
 * When it is, ask Steam which DLC the player owns and return the matching product
 * ids here (disk02..., pack01..., theme_..., and the bundle ids), mapped from the
 * Steam app ids. itch.io has no in-game ownership check; its downloads are separate builds.
 */
export async function storefrontOwnedProducts(_s: Storefront): Promise<string[]> {
  // TODO(steam): ISteamApps::BIsDlcInstalled for each DLC app id -> our product ids.
  return [];
}

export class NoBilling implements Billing {
  readonly kind = 'none' as const;
  constructor(readonly storefront: Storefront) {}

  async purchase(_id: string): Promise<PurchaseResult> {
    return { ok: false, reason: 'unavailable', message: `BUY ON THE ${storefrontName(this.storefront).toUpperCase()} PAGE` };
  }

  async restore(): Promise<Restored> {
    return { owned: await storefrontOwnedProducts(this.storefront), member: null };
  }
}
