// The shop: the catalog (src/catalog.ts, data only, shared with the website)
// plus what needs a player's profile.

import type { Profile } from './profile';
import { ownsProduct } from './entitlements';

export * from './catalog';

/** Does the player have it? A wrapper over the entitlements, so LOCKNET membership counts too. */
export const owns = (p: Profile, id: string) => ownsProduct(p, id);
