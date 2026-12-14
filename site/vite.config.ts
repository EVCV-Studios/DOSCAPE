// The DOSCAPE website (home page, how to play, disks, news, press, help, legal
// pages). A small React app, separate from the game itself; built into
// dist-site/, with the game at /play/ (see docs/WEBSITE.md).
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { securityTxt } from './securityTxt';

const CHAPTERS_DIR = join(import.meta.dirname, '..', 'chapters');

/**
 * `virtual:chapters`: each chapter's number and title, read from
 * chapters/*.yaml at build time. Only those two fields leave the file: the
 * chapters also hold their solutions, which must never reach the website.
 */
function chapterTitles(): Plugin {
  const ID = 'virtual:chapters';
  return {
    name: 'chapter-titles',
    resolveId: (id) => (id === ID ? '\0' + ID : null),
    load(id) {
      if (id !== '\0' + ID) return null;
      const list = readdirSync(CHAPTERS_DIR)
        .filter((f) => /^ch\d+\.ya?ml$/.test(f))
        .sort()
        .map((f) => {
          this.addWatchFile(join(CHAPTERS_DIR, f));
          const data = parseYaml(readFileSync(join(CHAPTERS_DIR, f), 'utf8')) as { title?: unknown };
          return { n: Number(/\d+/.exec(f)![0]), title: String(data.title ?? '') };
        });
      return `export default ${JSON.stringify(list)};`;
    },
  };
}

/** /.well-known/security.txt: where to report a security problem (docs/WEBSITE.md). */
function securityFile(): Plugin {
  return {
    name: 'security-txt',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '.well-known/security.txt', source: securityTxt(new Date()) });
    },
  };
}

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react(), chapterTitles(), securityFile()],
  build: { outDir: '../dist-site', emptyOutDir: true },
  server: { port: 5174 },
});
