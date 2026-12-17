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
    expect(signing).not.toMatch(/secrets\.(?!RELEASE_)/);
  });
}
