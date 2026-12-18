import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const FEEDS = [
  ['The Hindu', 'https://www.thehindu.com/news/national/feeder/default.rss'],
  ['Indian Express', 'https://indianexpress.com/section/india/feed/'],
  ['Hindustan Times', 'https://www.hindustantimes.com/feeds/rss/india-news/rssfeed.xml'],
  ['Times of India', 'https://timesofindia.indiatimes.com/rssfeeds/-2128936835.cms'],
  ['The Hindu', 'https://www.thehindu.com/business/feeder/default.rss'],
];
const DAYS = 4;
const SKIP = /\b(horoscope|quiz|live updates?|in pics|photos|watch|video|recipe|crossword|wordle)\b/i;
const STOP = new Set(('the a an of to in on for and or with at by from as is are was were be been after over amid says said '
  + 'new its it this that his her their into about up out than more first not no will can has have had who what why how '
  + 'india indian news today day year govt government').split(' '));

const clean = s => (s || '')
  .replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&rsquo;|&lsquo;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const tag = (xml, t) => (xml.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)) || [])[1];
const keywords = t => new Set(t.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)));

const now = Date.now(), cutoff = now - DAYS * 864e5;
const old = existsSync('news-pool.json') ? JSON.parse(readFileSync('news-pool.json', 'utf8')) : [];
const pool = new Map(old.filter(i => Date.parse(i.date) > cutoff).map(i => [i.link || i.title, i]));

const report = {};
for (const [source, url] of FEEDS) {
  try {
    const xml = await (await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })).text();
    let n = 0;
    for (const it of xml.split(/<item[\s>]/).slice(1)) {
      const title = clean(tag(it, 'title'));
      if (!title || SKIP.test(title)) continue;
      const d = Date.parse(clean(tag(it, 'pubDate'))) || now;
      if (d < cutoff) continue;
      const link = clean(tag(it, 'link'));
      pool.set(link || title, { source, title, link, date: new Date(d).toISOString(),
        summary: clean(tag(it, 'description')).slice(0, 300) });
      n++;
    }
    report[url] = n;
  } catch (e) { report[url] = 'failed: ' + e.message; }
}
console.log(report);

const items = [...pool.values()]
  .map(i => ({ ...i, kw: keywords(i.title) }))
  .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

const clusters = [];
for (const it of items) {
  const match = clusters.find(c => c.items.some(x => {
    let n = 0; for (const w of it.kw) if (x.kw.has(w)) n++;
    return n >= 2 && n / Math.max(1, Math.min(it.kw.size, x.kw.size)) >= 0.4;
  }));
  match ? match.items.push(it) : clusters.push({ items: [it] });
}

for (const c of clusters) {
  c.outlets = new Set(c.items.map(i => i.source)).size;
  const latest = Math.max(...c.items.map(i => Date.parse(i.date)));
  c.score = c.outlets * 3 + Math.min(c.items.length, 6) - ((now - latest) / 864e5) * 1.5;
}

const top = clusters.sort((a, b) => b.score - a.score).slice(0, 3).map(c => {
  const best = c.items.find(i => i.summary && i.summary.length > 40) || c.items[0];
  return { title: best.title, summary: best.summary, source: best.source, link: best.link, date: best.date, outlets: c.outlets };
});

writeFileSync('news-pool.json', JSON.stringify([...pool.values()]));
if (top.length) writeFileSync('news.json', JSON.stringify({ fetched: new Date(now).toISOString(), top }, null, 2));
