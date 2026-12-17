// LOCKNET, the night-shift mainframe (site/src/mainframe.ts). Drawn outside the site's own
// layout, as an amber terminal with its own command line. It never asks for a name or a
// password. The output is a live region, so screen readers hear each reply.

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useGo } from '../router';
import { NEW_SESSION, mainframeStep, rememberVault, vaultOpened, type Session } from '../mainframe';

const BANNER = [
  'LOCK SYSTEMS LTD          LOCKNET/OS 2.1          TERMINAL T07',
  '',
  'CONNECT 2400. SESSION RESUMED.',
  'This session was left open by NIGHTJAR at 03:12.',
  'Type HELP for commands.',
];

interface Entry {
  typed?: string;
  out: string[];
}

export function Mainframe() {
  const go = useGo();
  const [log, setLog] = useState<Entry[]>([{ out: BANNER }]);
  const [value, setValue] = useState('');
  const session = useRef<Session>(NEW_SESSION);
  const input = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (vaultOpened()) session.current = { ...session.current, open: true };
  }, []);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [log]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const typed = value;
    setValue('');
    const r = mainframeStep(typed, session.current);
    session.current = r.session;
    if (r.opened) rememberVault();
    if (r.cls) {
      setLog([]);
      return;
    }
    setLog((l) => [...l, { typed, out: r.out }].slice(-60));
    if (r.bye) window.setTimeout(() => go('/'), 1200);
  };

  return (
    <div className="mf" onClick={() => input.current?.focus()}>
      <main className="mf-term">
        <h1 className="mf-sr">LOCKNET mainframe terminal</h1>
        <div className="mf-log" role="log" aria-live="polite">
          {log.map((e, i) => (
            <div key={i} className="mf-entry">
              {e.typed !== undefined && <p className="mf-typed">&gt; {e.typed}</p>}
              <pre className="mf-out">{e.out.join('\n')}</pre>
            </div>
          ))}
          <div ref={end} />
        </div>
        <form className="mf-line" onSubmit={submit}>
          <label htmlFor="mf-cmd" className="mf-prompt">&gt;</label>
          <input
            id="mf-cmd"
            ref={input}
            className="mf-input"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
            aria-label="Command"
            autoFocus
          />
        </form>
        <p className="mf-status" aria-hidden="true">
          <span>T07</span>
          <span>NIGHT SHIFT</span>
          <span>HELP  LIST  READ  WHO  BYE</span>
        </p>
      </main>
    </div>
  );
}
