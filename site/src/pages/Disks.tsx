// Every disk with its chapters, the PANES packs, the Box Set, LOCKNET and the
// extras. Straight from the game's own catalog (src/catalog.ts) and chapter
// titles (chapters/*.yaml, titles only), so it can't drift out of date.

import { Box, Cmd, PlayBtn } from '../components/Dos';
import { BRAND } from '../../../src/brand';
import { BOX, COSMETICS, DISKS, HINT_PACKS, MEMBERSHIPS, PACKS, RETRO_PACK, SUPPORTER, floppy, type Product } from '../../../src/catalog';
import chapters from 'virtual:chapters';

function price(p: Product): string {
  return p.status === 'soon' ? 'COMING SOON' : p.price;
}

/** "Chapters 11-20" -> [11, 20]. */
function range(p: Product): [number, number] | null {
  const m = /(\d+)\s*-\s*(\d+)/.exec(p.contents);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

function Disk({ d }: { d: Product }) {
  const r = range(d);
  const list = r ? chapters.filter((c) => c.n >= r[0] && c.n <= r[1]) : [];
  return (
    <article className={`disk${d.status === 'soon' ? ' disk-soon' : ''}`} id={d.id}>
      <pre className="floppy" aria-hidden="true">
        {floppy(d.label, d.title).join('\n')}
      </pre>
      <div className="disk-text">
        <h2 className="h-sec">
          {d.label}: {d.title}
        </h2>
        <p className="disk-meta">
          {d.contents} · <strong>{price(d)}</strong>
        </p>
        {d.blurb !== 'Coming soon.' && <p>{d.blurb}</p>}
        {list.length > 0 && (
          <ol className="chapters" start={list[0].n}>
            {list.map((c) => (
              <li key={c.n}>{c.title}</li>
            ))}
          </ol>
        )}
      </div>
    </article>
  );
}

function Row({ p }: { p: Product }) {
  return (
    <tr className={p.status === 'soon' ? 'dim' : undefined}>
      <th scope="row">{p.title}</th>
      <td>{p.blurb === 'Coming soon.' ? p.contents : p.blurb}</td>
      <td className="num">{price(p)}</td>
    </tr>
  );
}

export function Disks() {
  return (
    <div className="page disks-page">
      <Cmd dir="DISKS">DIR /W</Cmd>
      <h1 className="h-page">The disks</h1>
      <p className="lede">
        {BRAND.game} comes on floppy disks of ten chapters each, like shareware used to. Disk 1 is free. Each disk after it
        is a one-off purchase. There are no adverts.
      </p>

      <div className="disk-list">
        {DISKS.map((d) => (
          <Disk key={d.id} d={d} />
        ))}
      </div>

      <Box title={`${BRAND.gui} GAME PACKS`}>
        <p>Little games for the old windowed desktop hidden on the {BRAND.pc}. Nothing to do with escaping; everything to do with a wet lunch break in 1993.</p>
        <table className="price-table">
          <tbody>
            {PACKS.map((p) => (
              <Row key={p.id} p={p} />
            ))}
            <Row p={BOX} />
          </tbody>
        </table>
      </Box>

      <Box title={BRAND.net}>
        <p>
          {BRAND.net} is the game's optional online service: a free account (a handle and a password, no email) with a cloud
          save, your purchases on every device, and a weekly challenge with a leaderboard. Members also get:
        </p>
        <table className="price-table">
          <tbody>
            {MEMBERSHIPS.map((p) => (
              <Row key={p.id} p={p} />
            ))}
          </tbody>
        </table>
      </Box>

      <Box title="EXTRAS">
        <p>Nothing here makes the game easier to win, except hints, which you can also get free every day.</p>
        <table className="price-table">
          <tbody>
            {[...HINT_PACKS, ...COSMETICS, RETRO_PACK, SUPPORTER].map((p) => (
              <Row key={p.id} p={p} />
            ))}
          </tbody>
        </table>
      </Box>

      <p className="dim small">
        Prices are in pounds, including UK VAT. In the apps, the App Store or Google Play shows the price in your own currency.
        On Steam and itch.io the game is sold on its store page instead, with no purchases inside it.
      </p>

      <div className="page-cta">
        <PlayBtn />
      </div>
    </div>
  );
}
