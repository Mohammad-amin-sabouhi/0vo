// Search engine registry and the fast multi-engine web_search pipeline.
// Loads after core.js (it needs App).
(() => {
'use strict';
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Mobile Safari/537.36';
/* Multi-engine search: race the two fastest engines, fall back through the rest.
   At least one of seven free sources almost always answers, so search never stalls. */
const SEARCH_STATS = { wins: {}, last: '', calls: 0, fails: 0 };
function searchEngineOrder() {
  const all = ['freeserp', 'duck', 'bing', 'searx', 'mojeek', 'google-news', 'wikipedia', 'ddg-ia', 'lite-duck'];
  const win = SEARCH_STATS.wins;
  const preferred = Object.keys(win).sort((a, b) => (win[b] || 0) - (win[a] || 0)).slice(0, 2);
  const rest = all.filter(e => !preferred.includes(e));
  return [...preferred, ...rest];
}
const SEARCH_RUNNERS = {
  'freeserp': (q, args) => App.freeSerpSearch ? App.freeSerpSearch({ ...args, query: q }) : Promise.reject(new Error('unavailable')),
  'duck': q => duckSearch(q),
  'bing': q => bingSearch(q),
  'searx': q => searxSearch(q),
  'mojeek': q => mojeekSearch(q),
  'google-news': q => googleNewsSearch(q),
  'wikipedia': q => wikipediaSearch(q),
  'ddg-ia': q => ddgInstantAnswer(q),
  'lite-duck': q => liteDuckSearch(q),
};
function raceSearches(runners, ms) {
  return new Promise((resolve, reject) => {
    let pending = runners.length, done = false;
    const errors = [];
    const timer = setTimeout(() => { if (!done) { done = true; reject(errors.length ? errors[0] : new Error('Search timed out')); } }, ms);
    if (!pending) { clearTimeout(timer); return reject(new Error('No search engines')); }
    for (const r of runners) {
      r.then(v => { if (!done) { done = true; clearTimeout(timer); resolve(v); } })
        .catch(e => { errors.push(e); if (!done && --pending === 0) { done = true; clearTimeout(timer); reject(errors[0]); } });
    }
  });
}
async function multiSearch(q, args) {
  const order = searchEngineOrder();
  // Round 1: race the two engines the app trusts most. 9 s budget.
  const fast = order.slice(0, 2).map(n => SEARCH_RUNNERS[n](q, args).then(r => { SEARCH_STATS.wins[n] = (SEARCH_STATS.wins[n] || 0) + 1; return r; }));
  try { const r = await raceSearches(fast, 9000); SEARCH_STATS.last = q; SEARCH_STATS.calls++; return r; }
  catch (e) { /* fall through to the wider pool */ }
  // Round 2: race the next four engines. 12 s budget.
  const mid = order.slice(2, 6).map(n => SEARCH_RUNNERS[n](q, args).then(r => { SEARCH_STATS.wins[n] = (SEARCH_STATS.wins[n] || 0) + 1; return r; }));
  try { const r = await raceSearches(mid, 12000); SEARCH_STATS.calls++; return r; }
  catch (e) { /* last resort */ }
  // Round 3: everything else, one after another.
  for (const n of order.slice(6)) {
    try { const r = await SEARCH_RUNNERS[n](q, args); SEARCH_STATS.wins[n] = (SEARCH_STATS.wins[n] || 0) + 1; SEARCH_STATS.calls++; return r; }
    catch (e) { /* try the next engine */ }
  }
  SEARCH_STATS.calls++; SEARCH_STATS.fails++;
  throw new Error('All web search engines failed. Check your internet connection.');
}

/* ---- engine implementations (DuckDuckGo html/lite/IA, Bing RSS, SearX, Mojeek, Google News, Wikipedia) ---- */
function decodeEntities(s) {
  return String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
}
function safeParse(s) { try { return JSON.parse(s); } catch { return null; } }
async function net(url, headers, body, timeout, method) {
  const Ovo = App.Ovo || window.Ovo;
  return Ovo.Net.request(method || 'GET', url, headers || {}, body == null ? null : body, timeout || 20);
}
async function duckSearch(q) {
  const res = await net('https://html.duckduckgo.com/html/', { 'User-Agent': UA, Accept: 'text/html', 'Content-Type': 'application/x-www-form-urlencoded' }, 'q=' + encodeURIComponent(q), 25, 'POST');
  if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
  const html = res.body, out = [];
  const re = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(html)) && out.length < 7) {
    let link = decodeEntities(m[1]);
    const ud = /[?&]uddg=([^&]+)/.exec(link);
    if (ud) { try { link = decodeURIComponent(ud[1]); } catch {} }
    if (link.startsWith('//')) link = 'https:' + link;
    const title = decodeEntities(m[2].replace(/<[^>]+>/g, '')).trim();
    if (title && /^https?:\/\//.test(link)) out.push(`${out.length + 1}. ${title}\n${link}`);
  }
  if (!out.length) throw new Error('No results');
  return out.join('\n\n');
}
async function liteDuckSearch(q) {
  const res = await net('https://lite.duckduckgo.com/lite/?q=' + encodeURIComponent(q), { 'User-Agent': UA, Accept: 'text/html' }, null, 20);
  if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
  const html = res.body, out = [];
  const re = /<a[^>]*class="result-link"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(html)) && out.length < 7) {
    let link = decodeEntities(m[1]);
    const ud = /[?&]uddg=([^&]+)/.exec(link);
    if (ud) { try { link = decodeURIComponent(ud[1]); } catch {} }
    if (link.startsWith('//')) link = 'https:' + link;
    const title = decodeEntities(m[2].replace(/<[^>]+>/g, '')).trim();
    if (title && /^https?:\/\//.test(link)) out.push(`${out.length + 1}. ${title}\n${link}`);
  }
  if (!out.length) throw new Error('No results');
  return out.join('\n\n');
}
async function bingSearch(q) {
  const res = await net('https://www.bing.com/search?q=' + encodeURIComponent(q) + '&count=10&format=rss', { 'User-Agent': UA, Accept: 'application/rss+xml,text/xml' }, null, 20);
  if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
  const out = [];
  const re = /<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>[\s\S]*?(?:<description>([\s\S]*?)<\/description>)?[\s\S]*?<\/item>/g;
  let m;
  while ((m = re.exec(res.body)) && out.length < 8) {
    const title = decodeEntities(m[1].replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '')).trim();
    const link = decodeEntities(m[2].replace(/<!\[CDATA\[|\]\]>/g, '').trim());
    const snippet = decodeEntities((m[3] || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (title && link) out.push(`${out.length + 1}. ${title}\n${link}${snippet ? '\n' + snippet : ''}`);
  }
  if (!out.length) throw new Error('No results');
  return out.join('\n\n');
}
async function mojeekSearch(q) {
  const res = await net('https://www.mojeek.com/search?q=' + encodeURIComponent(q), { 'User-Agent': UA, Accept: 'text/html' }, null, 20);
  if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
  const html = res.body, out = [];
  const re = /<a[^>]*class="ob"[^>]*href="(https?:[^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(html)) && out.length < 8) {
    const link = decodeEntities(m[1]);
    const title = decodeEntities(m[2].replace(/<[^>]+>/g, '')).trim();
    if (title) out.push(`${out.length + 1}. ${title}\n${link}`);
  }
  if (!out.length) throw new Error('No results');
  return out.join('\n\n');
}
async function searxSearch(q) {
  const instances = ['https://searx.be', 'https://search.bus-hit.me', 'https://searx.tiekoetter.com'];
  let lastErr;
  for (const base of instances) {
    try {
      const res = await net(base + '/search?q=' + encodeURIComponent(q) + '&format=json', { 'User-Agent': UA, Accept: 'application/json' }, null, 15);
      if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
      const j = safeParse(res.body);
      const rows = Array.isArray(j?.results) ? j.results : [];
      const out = rows.slice(0, 8).map((r, i) => `${i + 1}. ${String(r.title || '').trim()}\n${r.url}${r.content ? '\n' + String(r.content).replace(/\s+/g, ' ').trim() : ''}`).filter(s => s.length > 4);
      if (!out.length) throw new Error('No results');
      return out.join('\n\n');
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('SearX failed');
}
async function wikipediaSearch(q) {
  const res = await net('https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=' + encodeURIComponent(q) + '&srlimit=5&format=json&origin=*', { Accept: 'application/json' }, null, 15);
  if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
  const j = safeParse(res.body);
  const rows = j?.query?.search || [];
  if (!rows.length) throw new Error('No results');
  const out = rows.map((r, i) => {
    const snip = String(r.snippet || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    return `${i + 1}. ${r.title} (Wikipedia)\nhttps://en.wikipedia.org/wiki/${encodeURIComponent(String(r.title).replace(/ /g, '_'))}\n${snip}`;
  });
  return 'Wikipedia results:\n\n' + out.join('\n\n');
}
async function googleNewsSearch(q) {
  const res = await net('https://news.google.com/rss/search?q=' + encodeURIComponent(q) + '&hl=en-US&gl=US&ceid=US:en', { 'User-Agent': UA, Accept: 'application/rss+xml,text/xml' }, null, 20);
  if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
  const out = [];
  const re = /<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>[\s\S]*?(?:<pubDate>([\s\S]*?)<\/pubDate>)?[\s\S]*?<\/item>/g;
  let m;
  while ((m = re.exec(res.body)) && out.length < 8) {
    const title = decodeEntities(m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim());
    const link = decodeEntities(m[2].replace(/<!\[CDATA\[|\]\]>/g, '').trim());
    const d = m[3] ? new Date(m[3].trim()) : null;
    const date = d && !isNaN(d) ? d.toISOString().slice(0, 10) : '';
    if (title && link) out.push(`${out.length + 1}. ${title}${date ? ' (' + date + ')' : ''}\n${link}`);
  }
  if (!out.length) throw new Error('No results');
  return 'News results:\n\n' + out.join('\n\n');
}
async function ddgInstantAnswer(q) {
  const res = await net('https://api.duckduckgo.com/?q=' + encodeURIComponent(q) + '&format=json&no_html=1&skip_disambig=1', { Accept: 'application/json' }, null, 12);
  if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
  const j = safeParse(res.body);
  const text = String(j?.AbstractText || j?.Answer || '').trim();
  if (!text) throw new Error('No instant answer');
  const src = j?.AbstractURL ? '\nSource: ' + j.AbstractURL : '';
  return `Instant answer for "${q}":\n${text}${src}`;
}

// Install onto App and onto window.Ovo for runTool and tests.
App.multiSearch = multiSearch;
App.searchEngineOrder = searchEngineOrder;
App.searchStats = SEARCH_STATS;
App.freeSerpSearch = App.freeSerpSearch || null;
})();
