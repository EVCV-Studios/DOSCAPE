import { Cmd } from '../components/Dos';
import { KIND_LABEL, NEWS, newsDay } from '../news';
import { BRAND } from '../../../src/brand';

export function News() {
  return (
    <div className="page prose-page">
      <Cmd dir="NEWS">TYPE NEWS.TXT | MORE</Cmd>
      <h1 className="h-page">News</h1>
      <p className="lede">
        What's new in {BRAND.game}, what's coming, and what's being fixed. <a href="/news.xml">RSS feed</a>.
      </p>
      <ol className="news">
        {NEWS.map((p) => (
          <li key={p.id} id={p.id} className={`news-post news-${p.kind}`}>
            <p className="news-meta">
              <span className="tag">{p.kind === 'issue' && p.fixed ? 'FIXED' : KIND_LABEL[p.kind]}</span>{' '}
              <time dateTime={p.date}>{newsDay(p.date)}</time>
            </p>
            <h2 className="h-sec">{p.title}</h2>
            {p.body.map((b) => (
              <p key={b}>{b}</p>
            ))}
          </li>
        ))}
      </ol>
    </div>
  );
}
