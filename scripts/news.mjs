import { writeFileSync } from 'node:fs';

const FEEDS = [
  ['The Hindu', 'https://www.thehindu.com/news/national/feeder/default.rss'],
  ['Indian Express', 'https://indianexpress.com/section/india/feed/'],
];

const clean = s => (s || '')
  .replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const tag = (xml, t) => (xml.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)) || [])[1];

const out = { fetched: new Date().toISOString(), items: [] };
for (const [source, url] of FEEDS) {
  try {
    const xml = await (await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })).text();
    for (const it of xml.split('<item').slice(1, 4)) {
      out.items.push({
        source,
        title: clean(tag(it, 'title')),
        summary: clean(tag(it, 'description')).slice(0, 300),
        link: clean(tag(it, 'link')),
      });
    }
  } catch (e) { console.error(source, e.message); }
}
if (out.items.length) writeFileSync('news.json', JSON.stringify(out, null, 2));
