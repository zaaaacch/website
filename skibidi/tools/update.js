#!/usr/bin/env node
// Run this after any change, before pushing:   node tools/update.js
//
//  1. checks games.json (check_games.py) and fantasy.json
//  2. refreshes the ?v= tags in index.html, so phones load new code instead of a saved copy
//  3. opens every page in a phone-sized browser (tools/regression.html), when Playwright is installed
//  4. prints what changed on the site since the last commit: new games, standings, records,
//     awards, champions and the top of each "Latest games" box
//
//   --since REF   compare with another commit (default HEAD; use HEAD~1 right after committing)
//   --no-browser  skip step 3
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
const { execFileSync, spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const since = args.includes('--since') ? args[args.indexOf('--since') + 1] : 'HEAD';
let failed = false;
const title = (t) => console.log(`\n== ${t}`);

/* 1. data */
title('Checking games.json');
const py = ['python3', 'python', 'py'].map((c) => spawnSync(c, ['check_games.py', 'games.json'], { cwd: ROOT, encoding: 'utf8' })).find((r) => !r.error && /sessions,/.test(r.stdout));
if (!py) { console.log('ERROR check_games.py did not run. Is Python installed?'); failed = true; }
else { console.log(py.stdout.trim()); if (py.status) failed = true; }

title('Checking fantasy.json');
try {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
  const F = require('../fantasy.js').build(read('fantasy.json')), D = require('../stats.js').build(read('games.json'));
  const bad = F.crew.filter((n) => !D.players[n]).map((n) => `${n} has no player page: log them in a game first, or make them a guest`)
    .concat(F.seasons.filter((s) => s.lineups && !fs.existsSync(path.join(ROOT, 'fantasy', `${s.season}.json`))).map((s) => `fantasy/${s.season}.json is missing`));
  const s = F.seasons[F.seasons.length - 1];
  console.log(`${F.seasons.length} seasons, ${F.games.length} matchups. ${s.season}: ${s.done ? `${s.champion} won it` : `through week ${s.lastWeek}`}.`);
  bad.forEach((b) => console.log('ERROR ' + b)); if (bad.length) failed = true;
} catch (e) { console.log('ERROR ' + e.message); failed = true; }

/* 2. cache tags: a hash of each file, so they change exactly when the file does */
title('Cache tags');
const page = path.join(ROOT, 'index.html'), html = fs.readFileSync(page, 'utf8');
const tagged = html.replace(/src="([\w.-]+\.js)\?v=[^"]*"/g, (_, f) => `src="${f}?v=${crypto.createHash('sha1').update(fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n')).digest('hex').slice(0, 8)}"`);
if (tagged !== html) { fs.writeFileSync(page, tagged); console.log('Updated in index.html (commit it too).'); } else console.log('Up to date.');

/* 4. what changed */
function site(log) {
  const S = require('../stats.js'), I = require('../insights.js');
  const D = S.build(log), ins = I.build(D), out = { games: {}, latest: {}, boards: {}, records: {}, awards: {}, champs: [], players: Object.keys(D.players) };
  const side = (t) => S.list(S.people(t));
  const line = (g) => `${S.fmtDate(g.date)} ${g.sport} game ${g.num}: ${g.winner ? `${side(g.teams[g.winner - 1])} beat ${side(g.teams[2 - g.winner])} ${g.score ? g.score.slice().sort((a, b) => b - a).join('–') : ''}${g.status === 'forfeit' ? ' (forfeit)' : ''}` : `${side(g.teams[0])} vs ${side(g.teams[1])}, not played`}`;
  D.games.forEach((g) => { out.games[g.id] = line(g); });
  Object.entries(D.boards).forEach(([k, rows]) => {
    out.boards[k] = rows.map((r) => ({ name: r.p.name, rank: r.s.rank, rec: `${r.s.w}–${r.s.l}`, rating: Math.round(ins.ratings.R[k][r.p.name].now) }));
    const g = D.games.filter((x) => x.sport === k && x.counted).pop();
    if (g) out.latest[k] = line(g);
  });
  Object.entries(ins.records).forEach(([k, rs]) => rs.forEach((r) => { out.records[`${k}: ${r.label}`] = `${r.text} (${[...new Set(r.holders.map((h) => h.name || side(h.team)))].join('; ')})`; }));
  Object.entries(ins.awards).forEach(([k, as]) => as.forEach((a) => { out.awards[`${k}: ${a.title}`] = `${S.list(a.names)}, ${a.text}`; }));
  out.champs = D.sessions.filter((s) => s.champions).map((s) => `${S.fmtDate(s.date)} ${s.sport}: ${side(s.champions)}`);
  return out;
}
function report() {
  title(`What changed on the site since ${since}`);
  let old;
  try { old = site(JSON.parse(execFileSync('git', ['show', `${since}:./games.json`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 }))); }
  catch (e) { console.log(`Couldn't read games.json at ${since}: ${e.message.split('\n')[0]}`); failed = true; return; }
  const now = site(JSON.parse(fs.readFileSync(path.join(ROOT, 'games.json'), 'utf8')));
  let n = 0;
  const show = (head, rows) => { if (rows.length) { n += rows.length; console.log(`${head}\n${rows.map((r) => '  ' + r).join('\n')}`); } };
  const diff = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).map((k) => `${k}: ${a[k] || 'none'} -> ${b[k] || 'none'}`);
  show('New games', Object.keys(now.games).filter((k) => !old.games[k]).map((k) => now.games[k]));
  show('Removed games', Object.keys(old.games).filter((k) => !now.games[k]).map((k) => old.games[k]));
  show('Edited games', Object.keys(now.games).filter((k) => old.games[k] && old.games[k] !== now.games[k]).map((k) => `${old.games[k]} -> ${now.games[k]}`));
  show('New players', now.players.filter((p) => !old.players.includes(p)));
  show('Champions', now.champs.filter((c) => !old.champs.includes(c)));
  show('Records', diff(old.records, now.records));
  show('Awards', diff(old.awards, now.awards));
  Object.entries(now.boards).forEach(([k, rows]) => show(`${k} standings`, rows.map((r) => {
    const o = (old.boards[k] || []).find((x) => x.name === r.name);
    if (o && o.rank === r.rank && o.rec === r.rec && o.rating === r.rating) return '';
    return `#${r.rank} ${r.name} ${r.rec}, rating ${r.rating}${o ? ` (was #${o.rank}, ${o.rec}, ${o.rating})` : ' (new)'}`;
  }).filter(Boolean)));
  if (!n) console.log('Nothing in the stats.');
  console.log(`Top of each "Latest games" box\n${Object.values(now.latest).map((l) => '  ' + l).join('\n')}`);
}

/* 3. every page, in a real browser */
async function browser() {
  title('Opening every page');
  let pw;
  const places = ['playwright'];
  try { places.push(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8', shell: process.platform === 'win32' }).trim(), 'playwright')); } catch (e) { /* no npm */ }
  for (const p of places) { try { pw = pw || require(p); } catch (e) { /* try the next place */ } }
  if (!pw) { console.log('SKIPPED: Playwright is not installed. Open tools/regression.html from a local server instead.'); return; }
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
  const server = http.createServer((q, r) => {
    const f = path.join(ROOT, path.normalize(decodeURIComponent(q.url.split('?')[0])));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'text/plain' }); fs.createReadStream(f).pipe(r);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  let b;
  try {
    b = await pw.chromium.launch();
    const p = await b.newPage();
    await p.route(/^https:/, (r) => r.abort()); // web fonts aren't needed here
    await p.goto(`http://127.0.0.1:${server.address().port}/tools/regression.html`);
    await p.waitForFunction(() => /passed|crashed/.test(document.getElementById('sum').textContent), null, { timeout: 300000 });
    const res = await p.evaluate(() => ({ sum: document.getElementById('sum').textContent, bad: [...document.querySelectorAll('.t.fail')].map((x) => x.innerText.slice(0, 1500)) }));
    res.bad.forEach((x) => console.log(x)); console.log(res.sum);
    if (!/ 0 failed/.test(res.sum)) failed = true;
  } catch (e) { console.log('ERROR ' + e.message.split('\n')[0]); failed = true; }
  if (b) await b.close();
  server.close();
}

(async () => {
  if (!args.includes('--no-browser')) await browser();
  try { report(); } catch (e) { console.log('ERROR ' + e.stack); failed = true; }
  console.log(failed ? '\nNOT READY: fix the errors above before pushing.' : '\nREADY to commit and push.');
  process.exitCode = failed ? 1 : 0;
})();
