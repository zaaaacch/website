#!/usr/bin/env node
// Turns a plain-text recap into a session in games.json, so nothing is typed into JSON by hand.
//
//   node tools/add.js recap.txt            add it (then run: node tools/update.js)
//   node tools/add.js recap.txt --dry-run  show what would be added, change nothing
//   node tools/add.js recap.txt --append   more games for a session that is already logged
//   node tools/add.js recap.txt --new Sam  allow a player who isn't in the log yet (repeat for more)
//
// Recap format:
//   2026-12-27 pickleball
//   round robin
//   Jack/Liam 11-6 Ian/Dylan
//   Cooper/Kai 9-11 Zach/Steven   # any note
//   final
//   Jack/Liam 11-9 Zach/Steven
//
// - The first line is the date and sport. An optional "format: ..." line describes the session.
// - A line with just a stage (round robin, play-in, quarterfinal, semifinal, final, scrimmage, pickup)
//   applies to the games below it. "games" goes back to no stage.
// - Scores read left to right. "Jack/Liam forfeit Zach/Steven" means Zach and Steven forfeited.
// - ? is someone nobody can name: ?/?
// - Basketball in 1s and 2s: a "points: Jack 6, Ian 7" line under a game logs each player's points.
//   Shot logs and 2s-and-3s games still go in by hand (see UPDATING.md).
// Champions, runners-up and the round robin table are worked out by the site.
const fs = require('fs'), path = require('path');
const GAMES = path.join(__dirname, '..', 'games.json');
const STAGES = ['round robin', 'play-in', 'quarterfinal', 'semifinal', 'final', 'scrimmage', 'pickup'];

function parse(text, known) {
  const problems = [], games = [];
  let head = null, format = '', stage = '';
  const names = (side, where) => {
    let x = 0;
    return side.split('/').map((s) => s.trim()).map((n) => {
      if (n === '?') return `Unknown opponent ${++x}`;
      const hit = known.find((k) => k.toLowerCase() === n.toLowerCase());
      if (!hit) problems.push(`${where}: "${n}" isn't in the log. Fix the spelling, or pass --new ${n}`);
      return hit || n;
    });
  };
  text.split(/\r?\n/).forEach((raw, i) => {
    const [body, note] = raw.split('#').map((s) => s.trim()), where = `line ${i + 1}`;
    if (!body) return;
    if (!head) {
      const m = /^(\d{4}-\d{2}-\d{2})\s+(pickleball|basketball|rocketleague|rocket league)$/i.exec(body);
      if (!m) { problems.push(`${where}: start with a date and sport, like "2026-12-27 pickleball"`); head = {}; return; }
      head = { date: m[1], sport: m[2].toLowerCase().replace(' ', '') };
      return;
    }
    const low = body.toLowerCase();
    if (/^format:/i.test(body)) { format = body.slice(7).trim(); return; }
    if (low === 'games') { stage = ''; return; }
    const st = STAGES.find((s) => low === s || low === s + 's');
    if (st) { stage = st; return; }
    if (/^points:/i.test(body)) {
      const g = games[games.length - 1];
      if (!g || head.sport !== 'basketball') { problems.push(`${where}: a points line goes under a basketball game`); return; }
      g.players = {};
      body.slice(7).split(',').forEach((p) => {
        const m = /^(.+?)\s+(\d+)$/.exec(p.trim());
        if (!m) { problems.push(`${where}: can't read "${p.trim()}"`); return; }
        g.players[names(m[1], where)[0]] = { points: +m[2] };
      });
      return;
    }
    const m = /^(.+?)\s+(?:(\d+)\s*[-–]\s*(\d+)|(forfeit))\s+(.+)$/i.exec(body);
    if (!m) { problems.push(`${where}: can't read "${body}"`); return; }
    const teams = [names(m[1], where), names(m[5], where)];
    const g = { game: 0, stage, teams };
    if (m[4]) Object.assign(g, { winner: 1, score: null, status: 'forfeit', include_in_scoring: false });
    else {
      const score = [+m[2], +m[3]];
      if (score[0] === score[1]) problems.push(`${where}: a ${score[0]}-${score[1]} tie has no winner`);
      Object.assign(g, { winner: score[0] > score[1] ? 1 : 2, score, status: 'played', include_in_scoring: true });
      if (['scrimmage', 'pickup'].includes(stage)) Object.assign(g, { include_in_scoring: false, counts_for_individual_stats: true, counts_for_standings: false });
    }
    if (note) g.note = note;
    games.push(g);
  });
  if (!games.length) problems.push('no games found');
  if (!format) {
    const has = (s) => games.some((g) => g.stage === s), size = games.length ? Math.max(...games.flatMap((g) => g.teams.map((t) => t.length))) : 0;
    const po = has('final') || has('semifinal') || has('play-in');
    const kind = has('round robin') ? `round robin${po ? ' and playoffs' : ''}` : po ? 'playoffs' : 'games';
    format = head && head.sport === 'pickleball' ? `${size === 1 ? 'Singles' : 'Doubles'} ${kind}` : head && head.sport === 'basketball' ? `${size}v${size} basketball, 1s and 2s` : 'Private matches, mixed teams';
  }
  return { ...head, format, games, problems };
}

function add(log, r, append) {
  const same = log.sessions.filter((s) => s.date === r.date && s.sport === r.sport);
  if (append) {
    const s = same.filter((x) => x.source !== 'ballchasing').pop();
    if (!s) throw new Error(`no ${r.sport} session on ${r.date} to append to`);
    const from = Math.max(0, ...s.games.map((g) => g.game));
    r.games.forEach((g, i) => s.games.push({ ...g, game: from + i + 1 }));
    // written-out results would now be stale; the site works them out from the games
    ['round_robin', 'champions', 'runners_up'].forEach((k) => delete s[k]);
    return s;
  }
  const s = { id: '', date: r.date, sport: r.sport, format: r.format, games: r.games.map((g, i) => ({ ...g, game: i + 1 })) };
  for (let n = 1; !s.id || log.sessions.some((x) => x.id === s.id); n++) s.id = `${r.date}-${r.sport}-${String(n).padStart(2, '0')}`;
  log.sessions.push(s);
  return s;
}

function main() {
  const args = process.argv.slice(2), extra = [];
  for (let i; (i = args.indexOf('--new')) >= 0;) extra.push(args.splice(i, 2)[1]);
  const file = args.find((a) => !a.startsWith('--')), dry = args.includes('--dry-run'), append = args.includes('--append');
  if (!file) { console.error('Usage: node tools/add.js recap.txt [--dry-run] [--append] [--new Name]'); process.exit(2); }
  const log = JSON.parse(fs.readFileSync(GAMES, 'utf8'));
  const known = [...new Set(log.sessions.flatMap((s) => s.games.flatMap((g) => (g.teams || s.teams).flat())))].filter((n) => !/^unknown/i.test(n)).concat(extra);
  const r = parse(fs.readFileSync(file, 'utf8'), known);
  if (r.problems.length) { r.problems.forEach((p) => console.error('ERROR', p)); process.exit(1); }
  const already = log.sessions.find((s) => s.date === r.date && s.sport === r.sport);
  if (already && !append) console.log(`NOTE  ${already.id} already has ${already.games.length} games that day. This makes a second session; use --append to add to it instead.`);
  let s;
  try { s = add(log, r, append); } catch (e) { console.error('ERROR', e.message); process.exit(1); }
  console.log(`${s.id}: ${s.format}`);
  s.games.slice(-r.games.length).forEach((g) => console.log(`  ${g.game}. ${g.stage || 'game'}: ${g.teams[0].join('/')} ${g.score ? g.score.join('-') : 'win by forfeit over'} ${g.teams[1].join('/')}`));
  if (dry) { console.log('Dry run: nothing saved.'); return; }
  fs.writeFileSync(GAMES, JSON.stringify(log, null, 2) + '\n');
  console.log('Saved. Next: node tools/update.js');
}

if (require.main === module) main();
module.exports = { parse, add };
