// The one LOCKNET client the game uses. It is null when no service address was built in
// (VITE_LOCKNET_URL unset): then LOCKNET does not exist as far as the menus are concerned.

import { createClient, LOCKNET_URL, locknetEnabled, type LocknetClient } from './api';
import { sessionToken } from './session';

export const locknet: LocknetClient | null = locknetEnabled ? createClient({ base: LOCKNET_URL, token: sessionToken }) : null;
export { locknetEnabled };
