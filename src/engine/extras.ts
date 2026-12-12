// The files that exist on the DOS drive only for this player: the hunt files
// from mail they have opened, ACHIEVE.LOG, and the glyph files in C:\SEALED. Pass the result to dosStep.

import type { ExtraFile } from './dos';
import type { Book } from './mail';
import { huntFiles } from './mailstate';
import { BOOK } from './mailbook';
import { achieveLogFile, type AchieveEnv } from './achievements';
import { glyphFiles, type GlyphEnv } from './glyphs';
import type { Profile } from '../profile';

/**
 * The drive's extra files. A damaged save must never break the DOS prompt, so each part stands on
 * its own: if one cannot be worked out, the drive just lacks it.
 */
export function dosExtras(p: Profile, book: Book = BOOK, env?: AchieveEnv, glyphEnv?: GlyphEnv): ExtraFile[] {
  const out: ExtraFile[] = [];
  try { out.push(...huntFiles(book, p.mail)); } catch { /* no hunt files */ }
  try { out.push(achieveLogFile(p, env)); } catch { /* no ACHIEVE.LOG */ }
  try { out.push(...glyphFiles(p, glyphEnv)); } catch { /* no C:\SEALED */ }
  return out;
}
