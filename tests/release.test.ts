import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

for (const [file, job, environment] of [
  ['android', 'release', 'android-release'],
  ['ios-testflight', 'testflight', 'ios-release'],
]) {
  it(file + ' signs only the protected main event commit', () => {
    const workflow = readFileSync('.github/workflows/' + file + '.yml', 'utf8').replaceAll('\r', '');
    const [unsigned, signing] = workflow.split('  ' + job + ':\n');
    expect(unsigned).not.toContain('secrets.');
    expect(signing).toMatch(/^    if: github\.ref == 'refs\/heads\/main' && github\.ref_protected$/m);
    expect(signing).toContain('environment: ' + environment);
    expect(signing).toContain('ref: ${{ github.sha }}');
    const keys = file === 'android'
      ? ['ANDROID_KEYSTORE_BASE64', 'ANDROID_KEYSTORE_PASSWORD', 'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASSWORD', 'PLAY_SERVICE_ACCOUNT_JSON']
      : ['ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_KEY_P8_BASE64', 'MATCH_PASSWORD', 'MATCH_GIT_BASIC_AUTHORIZATION'];
    expect(new Set([...signing.matchAll(/secrets\.(\w+)/g)].map(m => m[1]))).toEqual(new Set(keys));
  });
}
