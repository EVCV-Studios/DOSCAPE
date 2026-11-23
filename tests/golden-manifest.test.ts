/// <reference types="node" />
// Provenance of the golden transcripts.
//
// tests/golden/*.json were recorded from the original hand-written engine and
// are the acceptance oracle for the chapter-data engine. MANIFEST.json holds the
// sha256 of each one. If a golden file is changed, regenerated or replaced, this
// test fails until someone edits MANIFEST.json by hand, in the same change, on
// purpose. (GOLDEN=overwrite in golden.test.ts rewrites the golden files but
// never the manifest, so overwriting them is always visible.)

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DIR = path.join(__dirname, 'golden');
const sha256 = (file: string) => crypto.createHash('sha256').update(fs.readFileSync(path.join(DIR, file), 'utf8').replace(/\r\n/g, '\n')).digest('hex');
const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'MANIFEST.json'), 'utf8')) as { files: Record<string, string> };
const onDisk = fs.readdirSync(DIR).filter((f) => f.endsWith('.json') && f !== 'MANIFEST.json').sort();

describe('golden provenance', () => {
  it('lists every golden file, and only those', () => {
    expect(Object.keys(manifest.files).sort()).toEqual(onDisk);
  });

  for (const file of Object.keys(manifest.files)) {
    it(`${file} still matches its recorded hash`, () => {
      expect(fs.existsSync(path.join(DIR, file)), `${file} is listed in MANIFEST.json but missing`).toBe(true);
      expect(sha256(file), `${file} changed: golden files must not be edited or regenerated`).toBe(manifest.files[file]);
    });
  }
});
