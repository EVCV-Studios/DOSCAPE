import type { Plugin } from 'vite';
import { defineConfig, configDefaults } from 'vitest/config';
import { parse as parseYaml } from 'yaml';
import { BRAND } from './src/brand.ts';
import { validateChapter, formatIssues } from './src/engine/validate.ts';
import { LIMITS } from './src/engine/limits.ts';
import { stripSolutions } from './src/engine/variants.ts';

/** Fills %BRAND_...% in index.html with the names from src/brand.ts. */
function brandHtml(): Plugin {
  return {
    name: 'brand-html',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => html.replaceAll('%BRAND_GAME%', BRAND.game).replaceAll('%BRAND_PC%', BRAND.pc).replaceAll('%BRAND_SLOGAN%', BRAND.slogan),
    },
  };
}

/**
 * Chapters are written as YAML (chapters/*.yaml) and shipped as JSON. This
 * turns each chapter file into a JSON module for dev, build and tests, and
 * checks it on the way: a broken chapter stops the build with a message that
 * says which file, where in it, and what is wrong.
 */
export function chapterYaml(): Plugin {
  // Each chapter carries its own solution, for the play-through tests. The
  // released game leaves it out, so nobody can read the answers in the files.
  let release = false;
  return {
    name: 'chapter-yaml',
    enforce: 'pre',
    configResolved(c) { release = c.command === 'build'; },
    transform(code, id) {
      if (id.includes('?')) return null; // ?raw, ?url and friends are not chapter loads
      const file = id.replaceAll('\\', '/');
      if (!/\/chapters\/[^/]+\.ya?ml$/.test(file)) return null;
      const name = 'chapters/' + file.split('/').pop();
      if (code.length > LIMITS.fileChars) this.error(`${name} is ${code.length} characters long; the limit for a chapter file is ${LIMITS.fileChars}`);
      let data: unknown;
      try {
        data = parseYaml(code);
      } catch (e) {
        this.error(`${name} is not valid YAML: ${(e as Error).message}`);
      }
      const issues = validateChapter(data, name);
      if (issues.length) this.error(`Chapter file has ${issues.length} problem${issues.length === 1 ? '' : 's'}:\n${formatIssues(issues)}`);
      if (release) stripSolutions(data as Record<string, unknown>);
      return { code: `export default ${JSON.stringify(data)};`, map: null };
    },
  };
}

/**
 * Tells the loading screen (in index.html) exactly which files the game needs
 * to start and how big each one is, so its progress bar is real. Also
 * preloads the screen font, so it downloads alongside the code instead of
 * after the stylesheet.
 */
function loaderManifest(): Plugin {
  let base = '/';
  return {
    name: 'loader-manifest',
    apply: 'build',
    configResolved(c) { base = c.base; },
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return html;
        const files: { n: string; u: string; s: number }[] = [];
        const size = (x: string | Uint8Array) => (typeof x === 'string' ? Buffer.byteLength(x) : x.byteLength);
        const entry = Object.values(bundle).find((c) => c.type === 'chunk' && c.isEntry);
        if (entry && entry.type === 'chunk') {
          files.push({ n: `${BRAND.exe}.EXE`, u: entry.fileName, s: size(entry.code) });
          for (const imp of entry.imports) {
            const c = bundle[imp];
            if (c?.type === 'chunk') files.push({ n: dosName(c.fileName, 'OVL'), u: c.fileName, s: size(c.code) });
          }
        }
        let font = '';
        for (const a of Object.values(bundle)) {
          if (a.type !== 'asset') continue;
          if (a.fileName.endsWith('.css')) files.push({ n: 'VIDEO.DRV', u: a.fileName, s: size(a.source) });
          if (a.fileName.endsWith('.woff2')) {
            files.unshift({ n: 'VGA8X16.FNT', u: a.fileName, s: size(a.source) });
            font = `<link rel="preload" href="${base}${a.fileName}" as="font" type="font/woff2" crossorigin>`;
          }
        }
        const data = `<script>window.__LD_FILES=${JSON.stringify(files)}</script>`;
        // Load the stylesheet without blocking the first paint, so the loading
        // screen shows at once; the game waits for it (id ld-css) before booting.
        return html
          .replace('<!--LD_FILES-->', font + data)
          .replace(/<link rel="stylesheet"([^>]*?)>/, '<link rel="stylesheet"$1 id="ld-css" media="print" onload="this.media=&quot;all&quot;">');
      },
    },
  };
}

/** Old DOS 8.3 file name, e.g. web-CddoNSGN.js -> WEB.OVL */
function dosName(file: string, ext: string) {
  const stem = (file.split('/').pop() ?? file).split(/[-.]/)[0].replace(/[^a-z0-9]/gi, '').slice(0, 8).toUpperCase();
  return `${stem || 'PART'}.${ext}`;
}

export default defineConfig({
  plugins: [chapterYaml(), brandHtml(), loaderManifest()],
  // server/ is its own project (LOCKNET): its tests run in the Workers runtime, with cd server && npm test.
  test: { exclude: [...configDefaults.exclude, 'server/**'] },
});
