import { describe, it, expect } from 'vitest';
import { BRAND } from '../src/brand';

// Guards for a rename: the names have to work as DOS file names.
describe('brand names', () => {
  it('the game and the desktop are valid DOS program names (8 letters or fewer)', () => {
    for (const n of [BRAND.exe, BRAND.gui]) expect(n).toMatch(/^[A-Z0-9]{1,8}$/);
  });
  it('product names stay short enough for the boot screens', () => {
    expect(BRAND.company.length).toBeLessThanOrEqual(16);
    expect(BRAND.prefix.length).toBeLessThanOrEqual(6);
  });
});
