// The DOS prompt along the bottom of every page. Type DIR, CD DISKS, HELP,
// DOSCAPE... (site/src/commands.ts). Ordinary links do the same jobs; this is
// the way the game itself works, so the site works that way too.

import { useEffect, useRef, useState } from 'react';
import { useGo, usePath } from '../router';
import { run, NEW_CTX, type Ctx } from '../commands';
import { PLAY_URL } from '../config';
import { setDisplay } from '../display';
import { GEMS, findGem, foundGems, resetGems } from '../secrets';
import { openOptions } from './Options';
import { BRAND } from '../../../src/brand';

/** Other parts of the site can type a line at the prompt (the gem counter types TYPE GEMS.LOG). */
export const typeAtPrompt = (line: string) => window.dispatchEvent(new CustomEvent<string>('dos-run', { detail: line }));

/** FORMAT C: went ahead (components/Breakdown.tsx listens). */
export const BREAKDOWN_EVENT = 'dos-breakdown';

/** "C:\DOSCAPE\DISKS" for /disks. */
export function cwdFor(path: string): string {
  const seg = path.split('/').filter(Boolean)[0];
  const name = { 'how-to-play': 'HOWTO', disks: 'DISKS', news: 'NEWS', support: 'HELP', press: 'PRESS', legal: 'LEGAL' }[seg ?? ''];
  return `C:\\${BRAND.game}${name ? '\\' + name : ''}`;
}

export function Prompt() {
  const path = usePath();
  const go = useGo();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const [lines, setLines] = useState<string[]>([]);
  const [history, setHistory] = useState<string[]>([]);
  const [back, setBack] = useState(-1);
  const ctx = useRef<Ctx>(NEW_CTX);

  // What this visitor has already recovered (secrets.ts).
  useEffect(() => {
    const found = foundGems();
    ctx.current = { ...ctx.current, found, recovered: found.some((g) => g.startsWith('chk')) };
    const onGem = () => {
      const f = foundGems();
      ctx.current = { ...ctx.current, found: f, recovered: f.length === 0 ? false : ctx.current.recovered };
    };
    window.addEventListener('gem', onGem);
    return () => window.removeEventListener('gem', onGem);
  }, []);

  // Like a real terminal: start typing anywhere (with nothing else focused)
  // and the letters go to the prompt. Only focuses it; never runs anything.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.key === ' ') return;
      const a = document.activeElement;
      if (a && a !== document.body && a.tagName !== 'HTML') return;
      if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
      input.current?.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // A new page clears what the last one printed.
  useEffect(() => setLines([]), [path]);

  const exec = (line: string) => {
    const before = ctx.current;
    const r = run(line, before);
    const shown = before.pending ? `${line.toUpperCase()}` : `${cwdFor(path)}>${line}`;
    ctx.current = {
      ...before,
      pending: r.pending,
      recovered: before.recovered || !!r.recover,
      xyzzy: before.xyzzy + (r.xyzzy ? 1 : 0),
    };
    if (r.resetGems) {
      resetGems();
      ctx.current = { ...ctx.current, found: [], recovered: false };
    }
    let extra: string[] = [];
    if (r.gem && findGem(r.gem, true)) {
      ctx.current = { ...ctx.current, found: foundGems() };
      extra = ['', `◆ LOST CLUSTER RECOVERED (${ctx.current.found.length} of ${GEMS.length}). TYPE GEMS.LOG to see them all.`];
    }
    if (r.cls) return setLines([]);
    setLines((old) => [...old, shown, ...r.out, ...extra].slice(-24));
    if (r.phosphor) setDisplay({ phosphor: r.phosphor });
    if (r.options) openOptions();
    if (r.breakdown) window.dispatchEvent(new Event(BREAKDOWN_EVENT));
    if (r.go) {
      if (r.go === path) setLines((old) => [...old, '(you are here)']);
      else go(r.go);
    }
    if (r.play) setTimeout(() => location.assign(PLAY_URL), 350);
  };

  useEffect(() => {
    const onRun = (e: Event) => exec((e as CustomEvent<string>).detail);
    window.addEventListener('dos-run', onRun);
    return () => window.removeEventListener('dos-run', onRun);
  });

  const submit = () => {
    const line = value;
    setValue('');
    setBack(-1);
    if (line.trim()) setHistory((h) => [line, ...h].slice(0, 20));
    exec(line);
  };

  return (
    <div className="prompt" role="search" aria-label="DOS prompt">
      {lines.length > 0 && (
        <pre className="prompt-out" aria-live="polite">
          {lines.join('\n')}
        </pre>
      )}
      <form
        className="prompt-line"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label htmlFor="dos-prompt" className="prompt-cwd">
          {cwdFor(path)}&gt;
        </label>
        <span className="prompt-field">
          <input
            ref={input}
            id="dos-prompt"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp' && history.length) {
                e.preventDefault();
                const i = Math.min(back + 1, history.length - 1);
                setBack(i);
                setValue(history[i]);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                const i = back - 1;
                setBack(Math.max(i, -1));
                setValue(i < 0 ? '' : history[i]);
              } else if (e.key === 'Escape') {
                setValue('');
                setLines([]);
                input.current?.blur();
              }
            }}
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            maxLength={60}
            aria-describedby="prompt-hint"
          />
          <span className="prompt-ghost" aria-hidden="true">
            <span className="prompt-ghost-text">{value}</span>
            <span className="cursor" />
          </span>
        </span>
        <span id="prompt-hint" className="prompt-hint">
          {value ? 'ENTER to run' : 'Type HELP'}
        </span>
      </form>
    </div>
  );
}
