// Vite plugins shared by the Worker build (vite.config.ts) and the tests (vitest.config.ts).
//
// The game engine (../src/engine) is plain TypeScript, and the Worker replays weekly-challenge
// transcripts with it. Two things in the game's own build setup have to be reproduced here:
//   1. chapters are YAML files that become JSON modules (the game's chapterYaml plugin, reused as is);
//   2. the engine finds them with import.meta.glob('/chapters/*.yaml'), where "/" is the root of
//      the GAME project. In this project "/" is server/, so the pattern is pointed at ../chapters.

import type { Plugin } from 'vite';
import { chapterYaml } from '../vite.config.ts';

function chapterGlob(): Plugin {
  return {
    name: 'locknet-chapter-glob',
    enforce: 'pre',
    transform(code, id) {
      const file = id.replaceAll('\\', '/');
      if (!file.endsWith('/src/engine/chapters.ts') || file.includes('/server/')) return null;
      if (!code.includes("'/chapters/*.yaml'")) this.error('src/engine/chapters.ts no longer calls import.meta.glob(\'/chapters/*.yaml\'): update server/build-plugins.ts');
      return { code: code.replace("'/chapters/*.yaml'", "'../../chapters/*.yaml'"), map: null };
    },
  };
}

/**
 * The Worker is private, but a chapter's walkthrough (`solution:`) still has no business in it: the
 * game's chapterYaml plugin strips it in a build, and this fails the build if one is still there.
 */
function noSolutions(): Plugin {
  return {
    name: 'locknet-no-solutions',
    enforce: 'post',
    apply: 'build',
    transform(code, id) {
      if (/\/chapters\/[^/]+\.ya?ml$/.test(id.replaceAll('\\', '/')) && /"solution"\s*:/.test(code)) {
        this.error(`${id} still has its solution in a Worker build`);
      }
      return null;
    },
  };
}

// (The game and the server each have their own copy of Vite installed, so the game's plugin type is
// the same plugin under a different name: hence the cast.)
export const enginePlugins = (): Plugin[] => [chapterGlob(), chapterYaml() as unknown as Plugin, noSolutions()];
