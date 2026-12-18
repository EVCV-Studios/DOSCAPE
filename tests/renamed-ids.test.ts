import { describe, it, expect } from 'vitest';
import { fixProfile, newProfile } from '../src/profile';

describe('shop items renamed before release', () => {
  it('maps old saved names and owned ids to the new ones', () => {
    const p = newProfile();
    Object.assign(p.settings, { phosphor: 'ibmblue', clicks: 'modelm', bootScreen: 'pentium' });
    p.owned = ['theme_ibmblue', 'clicks_modelm', 'boot_pentium', 'disk02'];
    const f = fixProfile(JSON.parse(JSON.stringify(p)));
    expect([f.settings.phosphor, f.settings.clicks, f.settings.bootScreen]).toEqual(['mainframe', 'spring', '1995']);
    expect(f.owned).toEqual(['theme_mainframe', 'clicks_spring', 'boot_1995', 'disk02']);
  });
  it('leaves current names alone', () => {
    const p = newProfile();
    Object.assign(p.settings, { phosphor: 'plasma', clicks: 'typewriter', bootScreen: '286' });
    const f = fixProfile(JSON.parse(JSON.stringify(p)));
    expect([f.settings.phosphor, f.settings.clicks, f.settings.bootScreen]).toEqual(['plasma', 'typewriter', '286']);
  });
});
