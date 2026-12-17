import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig, configDefaults } from 'vitest/config';
import { parse as parseYaml } from 'yaml';
import { BRAND } from './src/brand.ts';
import { validateChapter, formatIssues } from './src/engine/validate.ts';
import { LIMITS } from './src/engine/limits.ts';
import { validateMail, MAIL_FILE_LIMIT, type MailContext } from './src/engine/mailcheck.ts';
import { stripSolutions } from './src/engine/variants.ts';
import { validateSeal, sealSetProblems, SEAL_FILE_LIMIT, type Seal, type SealContext } from './src/engine/sealcheck.ts';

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
      // chapters/ are the menus' chapters; secret/ holds the hidden ones (src/disk0.ts), checked and stripped the same way.
      const where = /\/(chapters|secret)\/[^/]+\.ya?ml$/.exec(file);
      if (!where) return null;
      const name = `${where[1]}/` + file.split('/').pop();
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
 * The daily mail is written as YAML (mail/*.yaml) and shipped as JSON, checked
 * on the way like a chapter: a broken mail file stops the build and says which
 * file, where in it, and what is wrong. A challenge is checked against the real
 * chapters (it must name one that exists, with a goal that can be met).
 *
 * TODO: the answers to riddles and hunts are in the shipped JSON, so a determined
 * player can read them. Fine for now. Later, check replies on the LOCKNET server,
 * or ship only a hash of each answer.
 */
function mailYaml(): Plugin {
  let root = process.cwd();
  /** Which chapters exist, and the shortest known win of each (its own solution). */
  const chapterFacts = (): MailContext => {
    const chapters: MailContext['chapters'] = {};
    const dir = path.join(root, 'chapters');
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      if (!/\.ya?ml$/.test(f)) continue;
      const d = parseYaml(fs.readFileSync(path.join(dir, f), 'utf8')) as { chapter?: unknown; par?: unknown; solution?: unknown };
      if (typeof d?.chapter !== 'number') continue;
      chapters[d.chapter] = {
        par: typeof d.par === 'number' ? d.par : undefined,
        minMoves: Array.isArray(d.solution) ? d.solution.filter((c) => typeof c === 'string').length : undefined,
      };
    }
    return { chapters };
  };
  return {
    name: 'mail-yaml',
    enforce: 'pre',
    configResolved(c) { root = c.root; },
    transform(code, id) {
      if (id.includes('?')) return null;
      const file = id.replaceAll('\\', '/');
      if (!/\/mail\/[^/]+\.ya?ml$/.test(file)) return null;
      const name = 'mail/' + file.split('/').pop();
      if (code.length > MAIL_FILE_LIMIT) this.error(`${name} is ${code.length} characters long; the limit for a mail file is ${MAIL_FILE_LIMIT}`);
      let data: unknown;
      try {
        data = parseYaml(code);
      } catch (e) {
        this.error(`${name} is not valid YAML: ${(e as Error).message}`);
      }
      const issues = validateMail(data, name, chapterFacts());
      if (issues.length) this.error(`Mail file has ${issues.length} problem${issues.length === 1 ? '' : 's'}:\n${formatIssues(issues)}`);
      return { code: `export default ${JSON.stringify(data)};`, map: null };
    },
  };
}

/**
 * The seals (seals/*.yaml) are the sealed files of the story disks: the marks of a disk's glyphs and the
 * word they spell. Each file is checked on the way in, like a chapter or a mail file. The word is checked
 * against the real chapters' glyphs, but only once every chapter of the disk has one (see sealcheck.ts),
 * so until a disk's glyphs are all written the build says nothing about them.
 */
function sealYaml(): Plugin {
  let root = process.cwd();
  /** The glyph (mark and letter) of every chapter that has one, read from the chapter files. */
  const chapterGlyphs = (): SealContext => {
    const glyphs: SealContext['glyphs'] = {};
    const dir = path.join(root, 'chapters');
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      if (!/\.ya?ml$/.test(f)) continue;
      const d = parseYaml(fs.readFileSync(path.join(dir, f), 'utf8')) as { chapter?: unknown; glyph?: { mark?: unknown; letter?: unknown } };
      if (typeof d?.chapter !== 'number' || !d.glyph || typeof d.glyph.mark !== 'string' || typeof d.glyph.letter !== 'string') continue;
      glyphs[d.chapter] = { mark: d.glyph.mark, letter: d.glyph.letter };
    }
    return { glyphs };
  };
  /** The other seal files, to catch two seals for one disk. */
  const siblings = (): { file: string; seal: Seal }[] => {
    const dir = path.join(root, 'seals');
    const out: { file: string; seal: Seal }[] = [];
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []) {
      if (!/\.ya?ml$/.test(f)) continue;
      try {
        const d = parseYaml(fs.readFileSync(path.join(dir, f), 'utf8'));
        if (validateSeal(d, f, { glyphs: {} }).length === 0) out.push({ file: 'seals/' + f, seal: d as Seal });
      } catch { /* reported when that file itself is loaded */ }
    }
    return out;
  };
  return {
    name: 'seal-yaml',
    enforce: 'pre',
    configResolved(c) { root = c.root; },
    transform(code, id) {
      if (id.includes('?')) return null;
      const file = id.replaceAll('\\', '/');
      if (!/\/seals\/[^/]+\.ya?ml$/.test(file)) return null;
      const name = 'seals/' + file.split('/').pop();
      if (code.length > SEAL_FILE_LIMIT) this.error(`${name} is ${code.length} characters long; the limit for a seal file is ${SEAL_FILE_LIMIT}`);
      let data: unknown;
      try {
        data = parseYaml(code);
      } catch (e) {
        this.error(`${name} is not valid YAML: ${(e as Error).message}`);
      }
      const issues = validateSeal(data, name, chapterGlyphs());
      if (issues.length === 0) {
        // Two seals for one disk (or overlapping chapters): said once, on the file that comes later.
        const all = siblings();
        const mine = all.findIndex((x) => x.file === name);
        if (mine >= 0) issues.push(...sealSetProblems(all.slice(0, mine + 1)).filter((i) => i.file === name));
      }
      if (issues.length) this.error(`Seal file has ${issues.length} problem${issues.length === 1 ? '' : 's'}:\n${formatIssues(issues)}`);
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
  plugins: [chapterYaml(), mailYaml(), sealYaml(), brandHtml(), loaderManifest()],
  // server/ is its own project (LOCKNET): its tests run in the Workers runtime, with cd server && npm test.
  // Stray copies of the project under .claude/worktrees/ must not be picked up as tests.
  test: { exclude: [...configDefaults.exclude, 'server/**', '.claude/**'] },
});
