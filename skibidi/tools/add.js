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
// - Basketball: these lines go under the game they describe.
//     points: Jack 6, Ian 7              each player's points, when there is no shot log
//     shots: Ian 2, Cooper x1, Ian 1     every shot in order; x is a miss. Repeat the line for a long game.
//     makes only                         misses weren't logged, so leave the game out of FG %
//     values: 2s and 3s                  scored in 2s and 3s (the default is 1s and 2s)
//     team names: Dream Team, Team Cooper
//     history only                       show it in Matches, count it for nobody
//   Box scores and running scores are worked out from the shots, which must add up to the final score.
//   A game from the Hoops scorebook comes out in this format from tools/tracker_recap.js.
// Champions, runners-up and the round robin table are worked out by the site.
const fs = require('fs'), path = require('path');
const GAMES = path.join(__dirname, '..', 'games.json');
const POINTS_KEPT = 47 / 87; // how the Dec 30, 2025 game converted from 2s and 3s to 1s and 2s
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
    const extra = /^(?:(shots|values|team names):\s*(.+)|(makes only|history only))$/i.exec(body);
    if (extra) {
      const g = games[games.length - 1], kind = (extra[1] || extra[3]).toLowerCase();
      if (!g || head.sport !== 'basketball') { problems.push(`${where}: a "${kind}" line goes under a basketball game`); return; }
      if (kind === 'makes only') g.misses_tracked = false;
      else if (kind === 'history only') Object.assign(g, { history_only: true, include_in_scoring: false });
      else if (kind === 'team names') {
        g.team_names = extra[2].split(',').map((s) => s.trim());
        if (g.team_names.length !== 2) problems.push(`${where}: give two team names`);
      } else if (kind === 'values') {
        if (/^2s and 3s$/i.test(extra[2])) g.point_values = [2, 3];
        else if (!/^1s and 2s$/i.test(extra[2])) problems.push(`${where}: values are "1s and 2s" or "2s and 3s"`);
      } else {
        g.events = g.events || [];
        extra[2].split(',').forEach((p) => {
          const m = /^(.+?)\s+(x?)([123])$/i.exec(p.trim());
          if (!m) { problems.push(`${where}: can't read the shot "${p.trim()}"`); return; }
          g.events.push({ shot: g.events.length + 1, player: names(m[1], where)[0], team: 0, value: +m[3], made: !m[2], score_after: null });
        });
      }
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
  if (head && head.sport === 'basketball') games.forEach((g, i) => finishBasketball(g, `game ${i + 1}`, problems));
  if (!games.length) problems.push('no games found');
  if (!format) {
    const has = (s) => games.some((g) => g.stage === s), size = games.length ? Math.max(...games.flatMap((g) => g.teams.map((t) => t.length))) : 0;
    const aSide = games.length ? Math.max(...games.map((g) => Math.min(...g.teams.map((t) => t.length)))) : 0; // the bigger side may just have subs
    const po = has('final') || has('semifinal') || has('play-in');
    const kind = has('round robin') ? `round robin${po ? ' and playoffs' : ''}` : po ? 'playoffs' : '';
    format = head && head.sport === 'pickleball' ? `${size === 1 ? 'Singles' : 'Doubles'} ${kind}`.trim() : head && head.sport === 'basketball' ? games.every((g) => !g.players) ? 'Final score only' : `${aSide}v${aSide} basketball, ${games.some((g) => g.point_values) ? '2s and 3s' : '1s and 2s'}` : 'Private matches, mixed teams';
  }
  return { ...head, format, games, problems };
}

// Fills in what the shots say: sides, running score and box score. Checks them against the final score.
function finishBasketball(g, where, problems) {
  const vals = g.point_values || [1, 2], deep = vals[0] === 2;
  if (g.events) {
    if (g.players) problems.push(`${where}: give points or shots, not both`);
    if (g.misses_tracked === false && g.events.some((e) => !e.made)) problems.push(`${where}: says "makes only" but has misses`);
    if (g.misses_tracked !== false && g.events.every((e) => e.made)) problems.push(`${where}: every shot went in. If misses weren't logged, add a "makes only" line`);
    const box = {}, run = [0, 0], keys = deep ? ['made_2', 'made_3'] : ['one', 'two'];
    g.teams.flat().forEach((n) => {
      box[n] = { points: 0 };
      if (deep) keys.forEach((k) => { box[n][k] = 0; });
      else if (g.misses_tracked !== false) Object.assign(box[n], { fgm: 0, fga: 0, one_made: 0, one_attempted: 0, two_made: 0, two_attempted: 0 });
    });
    g.events.forEach((e) => {
      const side = g.teams.findIndex((t) => t.includes(e.player)), k = vals.indexOf(e.value), b = box[e.player];
      if (side < 0) { problems.push(`${where} shot ${e.shot}: ${e.player} isn't on either team`); return; }
      if (k < 0) { problems.push(`${where} shot ${e.shot}: a ${e.value} in a game scored in ${vals[0]}s and ${vals[1]}s`); return; }
      e.team = side + 1;
      if (e.made) { run[side] += e.value; b.points += e.value; }
      if (deep) b[keys[k]] += e.made ? 1 : 0;
      else if ('fga' in b) { b.fga++; b[`${keys[k]}_attempted`]++; if (e.made) { b.fgm++; b[`${keys[k]}_made`]++; } }
      e.score_after = run.slice();
    });
    if (g.score && String(run) !== String(g.score)) problems.push(`${where}: the shots add up to ${run.join('-')}, not ${g.score.join('-')}`);
    // the box score goes above the long shot list
    const ev = g.events; delete g.events; g.players = box; g.events = ev;
  } else if (g.misses_tracked === false) problems.push(`${where}: "makes only" needs a shots line`);
  else if (deep && g.players) problems.push(`${where}: a 2s and 3s game needs its shots, or just the final score with no points line`);
  else if (deep && g.score && !g.history_only) {
    const w = g.winner - 1, o = g.score.map((x) => Math.round(x * POINTS_KEPT));
    if (o[w] <= o[1 - w]) o[w] = o[1 - w] + 1;
    g.overall_score = o;
    g.overall_score_source = `Estimated: ${g.score.join('-')} scaled by how the Dec 30, 2025 game converted (87 points became 47).`;
  }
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
