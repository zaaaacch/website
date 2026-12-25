{
const $view = document.getElementById('view');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = window.Stats;
let D = null;
let I = null; // window.Insights.build(D): ratings, records, awards, streaks, recaps
let FV = null; // window.FantasyViews: the fantasy pages, or null when fantasy.json didn't load
let recSport = null;
let boardSport = 'pickleball';
const BOARDS = ['pickleball', 'basketball', 'rocketleague', 'fantasy'];
const sportKeys = () => BOARDS.filter((k) => k !== 'fantasy' || FV);
try { const saved = localStorage.getItem('crew-board'); if (BOARDS.includes(saved)) boardSport = saved; } catch (e) {}

const SPORT_NAMES = { pickleball: 'Pickleball', basketball: 'Basketball', rocketleague: 'Rocket League', fantasy: 'Fantasy' };
const chip = (sport) => `<span class="chip c-${esc(sport)}">${esc(SPORT_NAMES[sport] || sport)}</span>`;
const sportWord = (k) => (k === 'rocketleague' ? 'Rocket League' : SPORT_NAMES[k].toLowerCase()); // mid-sentence
const rec = (s) => `${s.w}\u2060–\u2060${s.l}`; // the joiners keep a record on one line
const pctTxt = (s) => (s.w + s.l ? (s.w / (s.w + s.l)).toFixed(3).replace(/^0/, '') : '—');
const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
const plink = (n) => {
  const p = D.players[n];
  if (!p) return esc(n);
  return `<a href="#player-${esc(p.slug)}">${esc(n)}</a>`;
};
// "A & B", "A, B & C"; unknown opponents are folded into "2 unknown players"
const teamTxt = (team, linked) => S.list(S.people(team).map((n) => (linked ? plink(n) : esc(n))));
const teamCommas = (team) => S.people(team).map(esc).join(', ');
const gameSlug = (g) => `game-${g.session.id}-${g.num}`.toLowerCase().replace(/[^a-z0-9-]/g, '-');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const isFx = (g) => g.sport === 'fantasy';
const gameLabel = (g) => (g.stage ? cap(g.stage) : isFx(g) ? 'Week ' + g.week : 'Game ' + g.num);
const gameHref = (g) => '#' + (isFx(g) ? g.id : gameSlug(g));
// fantasy goes by season and week, everything else by date
const dateTxt = (x) => (isFx(x) ? String(x.season) : S.fmtDate(x.date));
// a result from one player's side; fantasy keeps its decimals, and a few old scores were never recovered
const scoreTxt = (r) => (r.mine == null ? '—' : isFx(r.g) ? `${r.mine.toFixed(2)}–${r.theirs.toFixed(2)}` : `${r.mine}–${r.theirs}`);
const rating = (sport, n) => (I.ratings.R[sport] || {})[n];
const formDots = (form) => form.length ? `<span class="form" role="img" aria-label="Last ${form.length}: ${form.map((w) => (w ? 'win' : 'loss')).join(', ')}">${form.map((w) => `<i class="${w ? 'w' : 'l'}"></i>`).join('')}</span>` : '';
const streakWords = (c) => (c >= 2 ? `Won ${c} straight` : c <= -2 ? `Lost ${-c} straight` : c === 1 ? 'Won last game' : c === -1 ? 'Lost last game' : '');
const rdiff = (after, d) => Math.round(after) - Math.round(after - d); // matches the numbers on screen
const delta = (d, after) => { d = after == null ? Math.round(d) : rdiff(after, d); return d ? `<small class="dl ${d > 0 ? 'up' : 'dn'}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</small>` : ''; };
function spark(hist) {
  const v = [I.ratings.START, ...hist.map((x) => x.rating)];
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const pts = v.map((y, i) => `${(64 * i / (v.length - 1 || 1)).toFixed(1)},${(18 - 16 * (y - lo) / span).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 64 20" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"></polyline></svg>`;
}
const recSlug = (label) => label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const recordBadges = (g, big) => {
  const rs = I.recordsIn(g);
  if (!rs.length) return '';
  if (!big) return `<span class="rbadge" title="${esc(rs.map((r) => r.label).join(', '))}">${rs.length > 1 ? rs.length + ' records' : 'Record'}</span>`;
  return `<div class="recbar">${rs.map((r) => `<a class="rbadge big" href="#records/${g.sport}/${recSlug(r.label)}"><span class="rb-l">${r.tied ? 'Tied record' : 'Record'}</span><span>${esc(r.label)} · ${esc(r.text)}${r.who.length < 3 ? ' · ' + teamTxt(r.who) : ''}</span></a>`).join('')}</div>`;
};
// on the page of a game played in 2s and 3s, records show a smaller number than the box score: say why
const recordNote = (g) => {
  if (!converted(g) || !I.recordsIn(g).length) return '';
  const r = I.recordsIn(g).find((x) => /points/i.test(x.label) && x.who.length === 1 && g.box && g.box[x.who[0]] && g.overall.box);
  const n = r && r.who[0];
  return `<p class="mut rec-note">This game was played in 2s and 3s. Records count those as 1s and 2s${n ? `, so ${esc(n)}'s ${g.box[n].points} points here count as ${g.overall.box[n].points}` : ''}.</p>`;
};
const teamNames = (g) => g.raw.team_names || ['Blue', 'Orange'];
// scored in 2s and 3s: shown as played, counted as 1s and 2s everywhere else
const converted = (g) => (g.raw.point_values || [])[0] === 2;
const convNote = (g) => { const b = g.overall.score; return `Counts as ${g.raw.overall_score ? 'about ' : ''}${b[0]}–${b[1]} in overall stats (2s as 1s, 3s as 2s)`; };
const hasFlow = (g) => g.sport === 'basketball' && Array.isArray(g.raw.events) && g.raw.events.length > 0;

/* ---------- Game pages, in every sport: scoreboard, comparison bars, players side by side ----------
   Left is always blue and right is always orange. Only the winner's score is colored in.
   sides: [left, right], each { name, under, score, won } where won is the winner's label. */
const scoreboard = ({ title, bar, sides, foot }) => `<div class="card sboard"><h1 class="sr">${title}</h1><p class="mut">${bar}</p>
  <div class="sb-main">${sides.map((x, i) => `<div class="sb-side ${i ? 'sd-b' : 'sd-a'}${x.won ? ' won' : ''}"><div class="sb-name">${x.name}</div><div class="sb-under">${x.under || ''}</div>
    <div class="sb-score${String(x.score ?? '–').length > 3 ? ' long' : ''}">${x.score ?? '–'}</div><div class="sb-won">${x.won || ''}</div></div>`).join('')}</div><p class="mut">${foot}</p></div>`;
// rows: [label, left, right, format]. The longer bar is the higher number; rows with a missing side are dropped.
const compare = (rows, title = 'How they compare') => {
  const ok = rows.filter((r) => r && Number.isFinite(r[1]) && Number.isFinite(r[2]));
  if (!ok.length) return '';
  return `<section class="card cmp"><h2>${title}</h2>${ok.map(([label, a, b, f = String]) => {
    const top = Math.max(a, b, 0) || 1, bar = (v, o, c) => `<i class="${c}"><u${v < o ? ' class="lo"' : ''} style="width:${(100 * Math.max(v, 0) / top).toFixed(1)}%"></u></i>`;
    return `<div class="cmp-row"><b${a >= b ? ' class="hi"' : ''}>${f(a)}</b><span>${label}</span><b${b >= a ? ' class="hi"' : ''}>${f(b)}</b><div aria-hidden="true">${bar(a, b, 'sd-a')}${bar(b, a, 'sd-b')}</div></div>`;
  }).join('')}</section>`;
};
const dots = (parts) => parts.filter(Boolean).join(' · ');
const stacked = (team) => S.people(team).map((n) => `<span class="sb-p">${plink(n)}</span>`).join(''); // one player per line
const roster = (team) => S.people(team).map(plink).join(', ');
// Every stat for every player, one table per team. Players are never lined up against each other: nobody logs who guarded who.
// rows is a list of players per team and foot is each team's total; a player is a list of cells, [name, ...numbers].
const boxScore = ({ title = 'Box score', intro, sides, cols, rows, foot, wide, after = ['', ''] }) => {
  const keep = (r) => r.filter((v, j) => !j || rows.flat().some((x) => x[j] != null && x[j] !== '—')); // drop a column nobody has a number in
  cols = keep(['', ...cols]).slice(1); foot = foot.map(keep); rows = rows.map((t) => t.map(keep));
  return `<section class="card box"><h2>${title}</h2>${intro ? `<p class="mut" style="margin:6px 0 0;font-size:15px">${intro}</p>` : ''}<div class="boxes">${sides.map((n, i) => `<div><h3 class="${i ? 'sd-b' : 'sd-a'}"><i class="sw"></i>${n}</h3>
  <div class="scroll${wide ? ' wide' : ''}"><table><thead><tr><th scope="col">Player</th>${cols.map((c) => `<th scope="col" class="num">${c}</th>`).join('')}</tr></thead><tbody>${[...rows[i], foot[i]].map((r, k) => `<tr${k >= rows[i].length ? ' class="sum"' : ''}><th scope="row">${r[0]}</th>${r.slice(1).map((v, j) => `<td class="num">${j ? v ?? '—' : `<b>${v ?? '—'}</b>`}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${wide ? `<p class="swipe">${wide}</p>` : ''}${after[i]}</div>`).join('')}</div></section>`;
};
// rows: [side, name, rating after, change], or [side, name] for someone unrated
const ratingTable = (intro, who, rows) => `<section class="card"><h2>Ratings</h2><p class="mut" style="margin:6px 0 4px;font-size:15px">${intro}</p>
  <table class="rate" style="margin-top:8px"><thead><tr><th scope="col">${who}</th><th scope="col" class="num">Before</th><th scope="col" class="num">After</th><th scope="col" class="num">Change</th></tr></thead><tbody>${rows.map(([i, name, after, d]) => {
    const dd = d == null ? 0 : rdiff(after, d);
    return `<tr><th scope="row" class="${i ? 'sd-b' : 'sd-a'}"><i class="sw"></i>${name}</th>${d == null ? '<td class="num mut" colspan="3">not rated</td>' : `<td class="num">${Math.round(after - d)}</td><td class="num"><b>${Math.round(after)}</b></td><td class="num"><b class="${dd >= 0 ? 'upc' : 'dnc'}">${signed(dd)}</b></td>`}</tr>`;
  }).join('')}</tbody></table></section>`;
const total = (names, box, k) => names.reduce((t, n) => t + ((box[n] || {})[k] ?? NaN), 0); // NaN, so no bar, when anyone's number is missing

/* ---------- Leaderboards ---------- */
function viewBoards(path) {
  if (BOARDS.includes(path)) boardSport = path;
  if (!sportKeys().includes(boardSport)) boardSport = 'pickleball';
  const tabs = sportKeys().map((k) =>
    `<button class="pill" data-board="${k}" aria-pressed="${k === boardSport}">${SPORT_NAMES[k]}${!D.boards[k].length ? '<span class="soon">soon</span>' : ''}</button>`).join('');
  let body = '';
  const diffWord = boardSport === 'rocketleague' ? 'goal diff' : 'point diff';
  if (boardSport === 'fantasy') body = FV.board();
  else if (!D.boards[boardSport].length) {
    body = `<div class="card empty" style="margin-top:24px"><h2>No ${SPORT_NAMES[boardSport]} games yet</h2><p>Once the first matches are logged, standings show up here.</p></div>`;
  } else {
    const list = D.boards[boardSport];
    const podium = list.slice(0, 3).map((r, i) => {
      const line = boardSport === 'rocketleague'
        ? `${Math.round(S.avgScore(r.s))} avg score · ${r.s.goals} goals · ${rec(r.s)}`
        : boardSport === 'pickleball'
        ? `${rec(r.s)} · ${signed(r.s.pf - r.s.pa)} ${diffWord}`
        : `${S.ppg(r.s).toFixed(1)} pts a game · ${rec(r.s)}`;
      return `<a class="podium ${i === 0 ? 'first' : ''}" href="#player-${esc(r.p.slug)}">
        <div class="top"><span class="av">${esc(r.p.initials)}</span><span class="place">${['1st', '2nd', '3rd'][i]}</span></div>
        <div style="margin-top:auto"><div class="big">${esc(r.p.name)}</div><div style="margin-top:6px;opacity:.85">${line}</div></div></a>`;
    }).join('');
    const head = boardSport === 'rocketleague'
      ? `<th scope="col" style="width:7%">#</th><th scope="col">Player</th><th scope="col" class="num" style="white-space:nowrap">Avg score</th><th scope="col" class="num">Goals</th><th scope="col" class="num">Assists</th><th scope="col" class="num">Saves</th><th scope="col" class="num">Shots</th><th scope="col" class="num">MVPs</th><th scope="col" class="num">Demos</th><th scope="col" class="num">Record</th>`
      : boardSport === 'pickleball'
      ? `<th scope="col" style="width:7%">#</th><th scope="col">Player</th><th scope="col" class="num">Record</th><th scope="col" class="num">Win %</th><th scope="col" class="num hide-sm">Points</th><th scope="col" class="num">Diff</th><th scope="col" class="num hide-sm">Titles</th>`
      : `<th scope="col" style="width:7%">#</th><th scope="col">Player</th><th scope="col" class="num">PPG</th><th scope="col" class="num">FG %</th><th scope="col" class="num hide-sm">1s</th><th scope="col" class="num hide-sm">2s</th><th scope="col" class="num">Record</th>`;
    const rowOf = (r, i) => {
      const s = r.s, who = `<a class="pl" href="#player-${esc(r.p.slug)}"><span class="av sm">${esc(r.p.initials)}</span>${esc(r.p.name)}</a>`;
      if (boardSport === 'rocketleague') {
        return `<tr><td><b>${i + 1}</b></td><th scope="row" style="font-weight:400;white-space:nowrap">${who}</th><td class="num rtc">${(() => { const x = rating(boardSport, r.p.name); return x ? `<span class="rt"><b>${Math.round(x.now)}</b>${delta(x.lastSessionDelta, x.now)}</span>${spark(x.history)}` : '—'; })()}</td><td class="num"><b>${Math.round(S.avgScore(s))}</b></td><td class="num">${s.goals}</td><td class="num">${s.assists}</td><td class="num">${s.saves}</td><td class="num">${s.shots}</td><td class="num">${s.mvps || ''}</td><td class="num">${s.demos}</td><td class="num">${rec(s)}</td></tr>`;
      }
      if (boardSport === 'pickleball') {
        const titles = r.p.titles.filter((t) => t.sport === boardSport).length;
        return `<tr><td><b>${i + 1}</b></td><th scope="row" style="font-weight:400">${who}</th><td class="num rtc">${(() => { const x = rating(boardSport, r.p.name); return x ? `<span class="rt"><b>${Math.round(x.now)}</b>${delta(x.lastSessionDelta, x.now)}</span>${spark(x.history)}` : '—'; })()}</td><td class="num"><b>${rec(s)}</b></td><td class="num">${pctTxt(s)}</td><td class="num hide-sm">${s.pf}–${s.pa}</td><td class="num">${signed(s.pf - s.pa)}</td><td class="num hide-sm">${titles || ''}</td></tr>`;
      }
      return `<tr><td><b>${i + 1}</b></td><th scope="row" style="font-weight:400">${who}</th><td class="num rtc">${(() => { const x = rating(boardSport, r.p.name); return x ? `<span class="rt"><b>${Math.round(x.now)}</b>${delta(x.lastSessionDelta, x.now)}</span>${spark(x.history)}` : '—'; })()}</td><td class="num"><b>${S.ppg(s).toFixed(1)}</b></td><td class="num">${s.fga ? Math.round(100 * s.fgm / s.fga) + '%' : '—'}</td><td class="num hide-sm">${s.fga ? `${s.oneM}/${s.oneA}` : '—'}</td><td class="num hide-sm">${s.fga ? `${s.twoM}/${s.twoA}` : '—'}</td><td class="num">${rec(s)}</td></tr>`;
    };
    const rows = list.map((r, i) => rowOf(r, i).replace(/<\/tr>$/, `<td class="hide-sm">${formDots(I.streaks[r.p.name][boardSport].form)}</td></tr>`)).join('');
    const note = boardSport === 'rocketleague' ? 'Ranked by average score.' : boardSport === 'pickleball' ? 'Ranked by win %.' : 'Ranked by points per game.';
    body = `<div class="grid3 podiums">${podium}</div>
    <div class="row${boardSport === 'rocketleague' ? ' stack' : ''}"><section class="card main-col"><h2>${SPORT_NAMES[boardSport]} standings</h2><p class="mut" style="margin:6px 0 8px;font-size:15px">${note}</p>
    <div class="scroll wide ranked"><table><thead><tr>${head.replace('<th scope="col">Player</th>', '$&<th scope="col" class="num" title="Starts at 1000 and moves after every game. Beating a stronger team earns more. The arrow is the change over their last session.">Rating</th>')}<th scope="col" class="hide-sm">Form</th></tr></thead><tbody>${rows}</tbody></table></div><p class="swipe">Swipe the table for ${boardSport === 'rocketleague' ? 'shots, MVPs and demos' : 'more'} →</p></section>
    <aside class="side-col">${boardSport === 'pickleball' ? sideChamps() : ''}${sideLatest(boardSport)}</aside></div>`;
  }
  return `<section class="fade"><div style="display:flex;flex-wrap:wrap;gap:16px;align-items:flex-end;justify-content:space-between">
    <div><p class="kick">${boardSport === 'fantasy' ? `${D.fantasy.seasons.length} seasons · ${D.fantasy.games.length} matchups` : `${D.sessions.length} session${D.sessions.length === 1 ? '' : 's'} · ${D.games.filter((g) => g.counted).length} counted games`}</p><h1>Who's on top</h1></div>
    <div class="pills" role="group" aria-label="Sport">${tabs}</div></div>${body}</section>`;
}
function sideChamps() {
  const s = D.sessions.filter((x) => x.champions).slice().reverse();
  if (!s.length) return '';
  return `<section class="hero champs"><p class="kick mut" style="color:#A9ADA4">Tournament champions</p>
    ${gameList(s.map((x) => `<div class="champ"><div class="big">${teamTxt(x.champions, true)}</div><div class="when">${esc(SPORT_NAMES[x.sport])} · ${S.fmtDate(x.date)}</div></div>`), 4, 'champions')}</section>`;
}
// Every counted game of a sport, newest first, straight from the log. The newest few show;
// the rest sit behind "Show all", so no game is ever left out.
const sportGames = (sport) => D.games.filter((x) => x.sport === sport && x.counted).reverse();
const gameList = (rows, first, what = 'games') => rows.slice(0, first).join('') + (rows.length > first
  ? `<details class="allg"><summary>Show all ${rows.length} ${what}</summary>${rows.slice(first).join('')}</details>` : '');
function sideLatest(sport) {
  const g = sportGames(sport);
  if (!g.length) return '';
  const side = (x, i) => (x.raw.team_names ? esc(x.raw.team_names[i]) : teamTxt(x.teams[i]));
  return `<section class="card"><h2>Latest games</h2>
    ${gameList(g.map((x) => { const w = x.winner - 1; return `<a class="game" href="${gameHref(x)}" style="text-decoration:none"><span class="who"><b>${side(x, w)}</b> <span class="mut">beat ${side(x, 1 - w)}</span><span class="mut" style="display:block;font-size:13px">${S.fmtDate(x.date)} · ${esc(x.stage || 'game ' + x.num)}${x.raw.overtime ? ' · overtime' : ''}</span></span><span class="sc">${x.score[w]}–${x.score[1 - w]}</span></a>`; }), 5)}</section>`;
}

/* ---------- Matches ---------- */
const sessTab = {};
const PLAYOFF = ['play-in', 'quarterfinal', 'semifinal', 'final'];
const groupOf = (g) => (g.stage === 'round robin' ? 'rr' : PLAYOFF.includes(g.stage) ? 'po' : 'other');
const teamKey = (t) => t.slice().sort().join('|');
const PLAYED_FOR_FUN = ['scrimmage', 'pickup'];
// ballchasing_sync.py leaves a technical note when the replay file and ballchasing disagree on the score
const teamSwitch = (g) => g.sport === 'rocketleague' && /^score from the replay file/i.test(g.raw.note || '');
function matchRow(g) {
  const tags = [];
  if (g.stage) tags.push(esc(g.stage.charAt(0).toUpperCase() + g.stage.slice(1)));
  if (g.status === 'forfeit') tags.push('Forfeit · not counted');
  else if (g.status === 'skipped') tags.push('Not played');
  else if (g.raw.history_only) tags.push("History only, not in anyone's stats");
  else if (!g.counted) tags.push('Not counted');
  else if (g.raw.include_in_scoring === false) tags.push(PLAYED_FOR_FUN.includes(g.stage) ? "Counts for player stats, not the round robin" : 'Counts for player stats only');
  if (g.raw.score_source && /infer/i.test(g.raw.score_source)) tags.push('Score estimated');
  if (g.raw.note && g.status !== 'skipped' && g.stage !== 'scrimmage' && !teamSwitch(g)) tags.push(esc(g.raw.note));
  if (g.raw.format) tags.push(esc(g.raw.format));
  if (g.sport === 'rocketleague' && g.winner) {
    if (g.raw.title) tags.push(esc(g.raw.title));
    const mvp = g.box ? Object.entries(g.box).find(([, b]) => b.mvp) : null;
    if (mvp) tags.push(`MVP: ${esc(mvp[0])}`);
    if (g.raw.overtime) tags.push('Overtime');
  }
  if (g.sport === 'basketball' && g.winner) {
    if (converted(g)) tags.push(convNote(g));
    const pts = g.box ? Object.entries(g.box).filter(([, b]) => typeof b.points === 'number') : [];
    const hi = pts.length ? Math.max(...pts.map(([, b]) => b.points)) : null;
    const tops = pts.filter(([, b]) => b.points === hi).map(([n]) => esc(n));
    if (tops.length) tags.push(`Top scorer${tops.length > 1 ? 's' : ''}: ${tops.join(' & ')}&nbsp;(${hi})`);
  }
  const more = g.winner ? `<a href="${gameHref(g)}" aria-label="Details for game ${g.num}, ${S.fmtDate(g.date)}">Details →</a>` : '';
  const w = g.winner, sc = g.score || ['–', '–'];
  return `<div class="match"><span class="t ${w === 1 ? 'win' : w ? 'lose' : ''}">${teamTxt(g.teams[0], true)}</span><span class="s ${w === 2 ? 'lose' : ''}">${esc(sc[0])}</span>
    <span class="t ${w === 2 ? 'win' : w ? 'lose' : ''}">${teamTxt(g.teams[1], true)}</span><span class="s ${w === 1 ? 'lose' : ''}">${esc(sc[1])}</span>
    <div class="meta"><span>${['Game ' + g.num, ...tags].join(' · ')} ${g.winner ? recordBadges(g) : ''}</span>${more}</div></div>`;
}
function rrTable(s) {
  if (!s.round_robin) return '';
  return `<div class="scroll" style="margin:8px 0 4px"><table><thead><tr><th scope="col" style="width:12%">Seed</th><th scope="col">Team</th><th scope="col" class="num">W–L</th><th scope="col" class="num">Diff</th></tr></thead><tbody>
    ${s.round_robin.map((r, i) => `<tr><td><b>${r.seed || i + 1}</b></td><th scope="row" style="font-weight:600">${teamTxt(r.team, true)}</th><td class="num">${r.wins}–${r.losses}</td><td class="num">${signed(r.differential)}</td></tr>`).join('')}</tbody></table></div>
    ${s.round_robin_status === 'closed_early' ? '<p class="mut" style="margin:0 0 8px;font-size:14px">Round robin ended early.</p>' : ''}`;
}
function bracket(s, gs) {
  const seed = {};
  (s.round_robin || []).forEach((r, i) => { seed[teamKey(r.team)] = r.seed || i + 1; });
  const playIn = gs.filter((g) => g.stage === 'play-in' || (g.stage === 'round robin' && /play-in/i.test(g.raw.note || '')));
  const bySeed = (a, b) => Math.min(...a.teams.map((t) => seed[teamKey(t)] || 9)) - Math.min(...b.teams.map((t) => seed[teamKey(t)] || 9));
  const semis = gs.filter((g) => g.stage === 'semifinal').sort(bySeed);
  const fin = gs.filter((g) => g.stage === 'final');
  const box = (g) => {
    const side = (i) => {
      const t = g.teams[i], win = g.winner === i + 1, sd = seed[teamKey(t)];
      return `<div class="bk-team ${win ? 'win' : 'lose'}"><span class="bk-seed">${sd || ''}</span><span class="bk-name">${teamTxt(t, true)}</span><span class="bk-sc">${g.score ? esc(g.score[i]) : '–'}</span></div>`;
    };
    const tag = g.status === 'forfeit' ? 'Forfeit' : g.stage === 'round robin' ? 'Doubled as round robin game' : '';
    return `<div class="bk-match">${side(0)}${side(1)}${tag ? `<div class="bk-tag">${tag}</div>` : ''}</div>`;
  };
  const cols = [];
  if (playIn.length) cols.push(['Play-in', playIn.map(box).join('') + (semis.length > playIn.length ? '<div class="bk-match" aria-hidden="true" style="visibility:hidden">' + '<div class="bk-team">&nbsp;</div>'.repeat(2) + '</div>' : '')]);
  if (semis.length) cols.push(['Semifinals', semis.map(box).join('')]);
  if (fin.length) cols.push(['Final', fin.map(box).join('')]);
  if (s.champions) cols.push(['Champions', `<div class="bk-champ"><span class="mut" style="font-size:13px;color:#5A4A12">Won it all</span><b>${teamTxt(s.champions, true)}</b></div>`]);
  if (!cols.length) return '';
  return `<div class="scroll"><div class="bracket" style="grid-template-columns:repeat(${cols.length},minmax(210px,1fr))">
    ${cols.map(([h, body]) => `<div class="bk-col"><h3>${h}</h3><div class="bk-body">${body}</div></div>`).join('')}</div></div>`;
}
const M = { sort: 'new', sport: 'all', players: [], season: '', open: false, all: false }; // season: fantasy only, '' is the newest
const FIRST_SESSIONS = 8; // older sessions wait behind a button so the page stays quick on phones
// sessions collapsed on the Matches page, remembered on this device
const closed = new Set((() => { try { return JSON.parse(localStorage.getItem('crew-closed') || '[]'); } catch (e) { return []; } })());
const saveClosed = () => { try { localStorage.setItem('crew-closed', JSON.stringify([...closed])); } catch (e) {} };
const margin = (g) => (g.score && !g.raw.history_only && g.winner && g.status === 'played' ? Math.abs(g.overall.score[0] - g.overall.score[1]) : null);
function matchBar(total, extra) {
  const pill = (attr, k, label, on) => `<button class="pill" ${attr}="${k}" aria-pressed="${on}">${label}</button>`;
  const sorts = [['new', 'Newest'], ['old', 'Oldest'], ['close', 'Closest'], ['blow', 'Biggest wins']];
  const sports = [['all', 'All sports'], ...sportKeys().filter((k) => k === 'fantasy' || D.games.some((g) => g.sport === k)).map((k) => [k, SPORT_NAMES[k]])];
  const fx = M.sport === 'fantasy', names = (fx ? D.fantasy.crew.slice() : Object.keys(D.players)).sort();
  const years = fx ? D.fantasy.seasons.map((s) => String(s.season)).reverse() : [], year = M.season || years[0];
  const active = [fx && (year === 'all' ? 'All seasons' : year), M.sort !== 'new' && sorts.find((s) => s[0] === M.sort)[1], M.sport !== 'all' && SPORT_NAMES[M.sport], ...M.players].filter(Boolean);
  return `<details class="mfilters card" ${M.open ? 'open' : ''}>
    <summary><span class="msum-t">Sort &amp; filter</span><span class="msum-v">${active.length ? active.map(esc).join(' · ') : 'Newest · all sports · everyone'}</span><span class="msum-n">${total} game${total === 1 ? '' : 's'}</span><span class="msum-c" aria-hidden="true"></span></summary>
    <div class="mbody"><div class="mrow"><span class="mlab">Sort</span><div class="pills mp">${sorts.map(([k, l]) => pill('data-msort', k, l, M.sort === k)).join('')}</div></div>
    <div class="mrow"><span class="mlab">Sport</span><div class="pills mp">${sports.map(([k, l]) => pill('data-msport', k, l, M.sport === k)).join('')}</div></div>
    ${fx ? `<div class="mrow"><span class="mlab">Season</span><div class="pills mp">${[...years.map((y) => [y, y]), ['all', 'All']].map(([k, l]) => pill('data-mseason', k, l, year === k)).join('')}</div></div>` : ''}
    <div class="mrow"><span class="mlab">Featuring</span><div class="mchips">${names.map((n) => `<button class="mchip" data-mplayer="${esc(n)}" aria-pressed="${M.players.includes(n)}">${esc(n)}</button>`).join('')}</div></div>
    <p class="mut" style="margin:10px 0 0;font-size:14px">${total} game${total === 1 ? '' : 's'}${extra || ''}${M.players.length ? ` with ${S.list(M.players.map(esc))} in them` : ''}${M.sort !== 'new' || M.sport !== 'all' || M.players.length ? ' · <button class="linkbtn" data-mclear="1">Reset</button>' : ''}</p></div></details>`;
}

function recapHtml(s) {
  const lines = I.recap(s);
  return lines.length ? `<ul class="recap" aria-label="Recap">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '';
}

const sessToggle = (id, controls, label) => { const shut = closed.has(id); return `<button class="stog" data-sclose="${esc(id)}" aria-expanded="${!shut}" aria-controls="${controls}" aria-label="${shut ? 'Show' : 'Hide'} ${esc(label)}"><span>${shut ? 'Show' : 'Hide'}</span><i aria-hidden="true"></i></button>`; };

function viewMatches() {
  if (M.sport === 'fantasy') return FV.matches(M, matchBar);
  const want = (g) => (M.sport === 'all' || g.sport === M.sport) && M.players.every((n) => g.teams.some((t) => t.includes(n)));
  const shown = D.games.filter(want);
  const marginSort = M.sort === 'close' || M.sort === 'blow';
  const scored = marginSort ? shown.filter((g) => margin(g) !== null) : shown;
  const excluded = shown.length - scored.length;
  // fantasy weeks sit among the sessions by date. Margins don't compare across scoring systems, so the
  // closest and biggest-win lists leave fantasy to its own filter.
  const allWeeks = FV && M.sport === 'all' ? FV.weeks(M.players) : [], weeks = marginSort ? [] : allWeeks;
  const fxGames = allWeeks.reduce((n, w) => n + w.games.length, 0);
  const bar = matchBar(scored.length + (marginSort ? 0 : fxGames), marginSort && excluded ? ` scored · ${excluded} left out (forfeited, unplayed or history only)` : '')
    + (marginSort && fxGames ? '<p class="fx-more">Fantasy margins are on a different scale, so they have their own list. <button class="linkbtn" data-msport="fantasy">See fantasy →</button></p>' : '');
  if (!scored.length && !weeks.length) return `<section class="fade"><p class="kick">Every game ever logged</p><h1>Matches</h1>${bar}<section class="card"><p class="mut" style="margin:0">No games match. Try fewer players or another sport.</p></section></section>`;
  // Closest / biggest wins: one flat list across every session
  if (M.sort === 'close' || M.sort === 'blow') {
    const list = scored.slice().sort((x, y) => (M.sort === 'close' ? margin(x) - margin(y) : margin(y) - margin(x)) || y.order - x.order);
    const rows = list.map((g) => `<div class="mctx">${chip(g.sport)}<span class="mut">${S.fmtDate(g.date)} · ${esc(g.stage ? g.stage.charAt(0).toUpperCase() + g.stage.slice(1) : 'Game ' + g.num)} · won by ${Math.abs(g.score[0] - g.score[1])}${converted(g) ? ` (${g.raw.overall_score ? 'about ' : ''}${margin(g)} in 1s and 2s)` : ''}</span></div>${matchRow(g)}`).join('');
    return `<section class="fade"><p class="kick">${M.sort === 'close' ? 'Tightest finishes first' : 'Biggest margins first'}</p><h1>Matches</h1>${bar}<section class="card session">${rows}</section></section>`;
  }
  const asc = M.sort === 'old';
  const ordered = (list) => list.slice().sort((x, y) => asc ? x.num - y.num : y.num - x.num).map(matchRow).join('');
  const sessions = D.sessions.filter((s) => shown.some((g) => g.session === s)).concat(weeks);
  // a week comes before that day's sessions: it started days earlier
  sessions.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : (isFx(x) ? 0 : 1) - (isFx(y) ? 0 : 1)));
  if (!asc) sessions.reverse();
  const filteredByPlayer = M.players.length > 0;
  const waiting = M.all ? 0 : Math.max(0, sessions.length - FIRST_SESSIONS);
  if (waiting) sessions.length = FIRST_SESSIONS;
  const olderBtn = waiting ? `<button class="pill older" data-mall="1">Show ${waiting} ${asc ? 'newer' : 'older'} session${waiting === 1 ? '' : 's'}</button>` : '';
  const out = sessions.map((s) => {
    if (isFx(s)) return FV.weekCard(s);
    const gs = D.games.filter((g) => g.session === s && want(g));
    const groups = { po: gs.filter((g) => groupOf(g) === 'po'), rr: gs.filter((g) => groupOf(g) === 'rr'), other: gs.filter((g) => groupOf(g) === 'other') };
    const champs = s.champions ? `<span class="badge gold">Champions: ${teamTxt(s.champions, true)}</span>` : '';
    let body;
    if (filteredByPlayer || (!groups.po.length && !groups.rr.length)) {
      body = ordered(gs);
    } else {
      const tabs = [['po', 'Playoffs', groups.po.length], ['rr', 'Round robin', groups.rr.length], ['other', s.games.some((g) => g.stage === 'scrimmage') ? 'Scrimmages' : 'Other', groups.other.length], ['all', 'All games', gs.length]]
        .filter((t) => t[2]);
      const cur = tabs.some((t) => t[0] === sessTab[s.id]) ? sessTab[s.id] : tabs[0][0];
      const tbar = `<div class="pills stabs" role="group" aria-label="Show games">${tabs.map(([k, label, n]) =>
        `<button class="pill" data-stab="${esc(s.id)}|${k}" aria-pressed="${k === cur}">${label} <span class="soon">${n}</span></button>`).join('')}</div>`;
      let inner = '';
      if (cur === 'po') inner = bracket(s, gs) + `<details style="margin-top:12px"><summary style="cursor:pointer;font-weight:700;min-height:44px;display:flex;align-items:center">Playoff game details</summary>${ordered(groups.po)}</details>`;
      else if (cur === 'rr') inner = rrTable(s) + ordered(groups.rr);
      else if (cur === 'other') inner = ordered(groups.other);
      else inner = ordered(gs);
      body = tbar + inner;
    }
    const shut = closed.has(s.id), bid = 'sb-' + s.id.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const toggle = sessToggle(s.id, bid, `${SPORT_NAMES[s.sport] || s.sport}, ${S.fmtDate(s.date)}`);
    return `<section class="card session${shut ? ' shut' : ''}"><div class="session-head sh2"><div class="sh-l">${chip(s.sport)}<h2>${S.fmtDate(s.date)}</h2>${shut ? `<span class="mut" style="font-size:14px">${gs.length} game${gs.length === 1 ? '' : 's'}</span>` : champs}</div>${toggle}</div>
      ${shut ? '' : `<div id="${bid}"><p class="mut" style="margin:8px 0 0">${esc(s.format || '')}${filteredByPlayer ? ` · ${gs.length} of ${s.games.length} games` : ''}</p>${filteredByPlayer ? '' : recapHtml(s)}${body}</div>`}</section>`;
  }).join('');
  const allShut = sessions.every((s) => closed.has(s.id));
  const filtered = M.sport !== 'all' || M.players.length > 0;
  const ids = esc(sessions.map((s) => s.id).join(','));
  const bulkLabel = allShut ? (filtered ? `Show ${sessions.length} shown` : 'Show all sessions') : (filtered ? `Collapse ${sessions.length} shown` : 'Collapse all sessions');
  const bulk = sessions.length > 1 ? `<div class="sbulk"><button class="linkbtn" data-sall="${allShut ? 'open' : 'shut'}" data-ids="${ids}">${bulkLabel}</button></div>` : '';
  return `<section class="fade"><p class="kick">${asc ? 'Oldest first' : 'Newest first'} · every game ever logged</p><h1>Matches</h1>${bar}${bulk}${out}${olderBtn}</section>`;
}

/* ---------- Records & awards ---------- */
function holderHtml(h) {
  const who = h.name ? plink(h.name) : teamTxt(h.team, true);
  const when = h.g ? `<a class="rwhen" href="${gameHref(h.g)}">${dateTxt(h.g)} · ${esc(gameLabel(h.g)).replace(' ', '&nbsp;')}</a>`
    : h.season ? `<a class="rwhen" href="${sportHref(D.players[h.name], 'fantasy', h.season.season)}">${h.season.season} season</a>` : '';
  return `<span class="rwho">${who}</span>${when}`;
}
function viewRecords(path) {
  const [hSport, hRec] = (path || '').split('/');
  if (hSport) recSport = hSport;
  const sports = sportKeys().filter((k) => I.records[k]);
  if (!sports.length) return `<section class="card empty"><h2>No records yet</h2></section>`;
  const sp = sports.includes(recSport) ? recSport : sports.includes(boardSport) ? boardSport : sports[0];
  const tabs = sports.map((k) => `<button class="pill" data-rsport="${k}" aria-pressed="${k === sp}">${SPORT_NAMES[k]}</button>`).join('');
  const recs = I.records[sp].map((r) => {
    const hs = r.holders.slice(0, 2).map(holderHtml).join('<span class="rsep"></span>');
    const more = r.holders.length > 2 ? `<details class="rmore"><summary>+${r.holders.length - 2} more tied</summary><div class="rholders">${r.holders.slice(2).map(holderHtml).join('')}</div></details>` : '';
    return `<div class="rec${hRec === recSlug(r.label) ? ' hit' : ''}" id="rec-${recSlug(r.label)}" tabindex="-1"><span class="rlab">${esc(r.label)}</span><b class="rval">${esc(r.text)}</b><div class="rholders">${hs}${more}</div></div>`;
  }).join('');
  const awards = (I.awards[sp] || []).map((w) => `<div class="award c-${sp}"><span class="atitle">${esc(w.title)}</span><b class="awho">${S.list(w.names.map(plink))}</b><span class="aval">${esc(w.text)}</span><span class="adesc">${esc(w.desc)}</span></div>`).join('');
  const overall = I.awards.overall.map((w) => `<div class="award"><span class="atitle">${esc(w.title)}</span><b class="awho">${S.list(w.names.map(plink))}</b><span class="aval">${esc(w.text)}</span><span class="adesc">${esc(w.desc)}</span></div>`).join('');
  const field = Object.values(D.players).filter((p) => I.streaks[p.name][sp])
    .map((p) => ({ p, st: I.streaks[p.name][sp] }))
    .sort((x, y) => y.st.current - x.st.current || y.st.longestWin - x.st.longestWin);
  const streakRows = field.map(({ p, st }) => `<tr><th scope="row" style="font-weight:600">${plink(p.name)}</th><td>${formDots(st.form)}</td><td class="num"><b class="${st.current > 0 ? 'upc' : 'dnc'}">${st.current > 0 ? 'W' : 'L'}${Math.abs(st.current)}</b></td><td class="num hide-sm">${st.longestWin}</td><td class="num hide-sm">${st.longestLoss}</td></tr>`).join('');
  const hot = field.filter((x) => x.st.current >= 3), cold = field.filter((x) => x.st.current <= -3);
  const heat = [hot.length && `<b class="upc">On fire:</b> ${hot.map((x) => `${plink(x.p.name)} (${x.st.current} straight)`).join(', ')}`, cold.length && `<b class="dnc">Ice cold:</b> ${cold.map((x) => `${plink(x.p.name)} (${-x.st.current} straight)`).join(', ')}`].filter(Boolean).join('<br>');
  const otd = I.onThisDay();
  const otdCard = otd.length ? `<section class="card otd"><h2>On this day</h2>${otd.map((s) => `<p style="margin:8px 0 0">${chip(s.sport)} <b>${S.fmtDate(s.date).replace(/, \d{4}$/, '')}, ${s.date.slice(0, 4)}</b> · ${new Date().getFullYear() - +s.date.slice(0, 4)} year${new Date().getFullYear() - +s.date.slice(0, 4) > 1 ? 's' : ''} ago${s.champions ? ` · ${teamTxt(s.champions, true)} won it` : ''} · <a href="#matches">See the games</a></p>${I.recap(s).length ? `<ul class="recap">${I.recap(s).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}`).join('')}</section>` : '';
  if (hRec) requestAnimationFrame(() => { const el = document.getElementById('rec-' + hRec); if (el) { el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); } });
  return `<section class="fade"><p class="kick">Recalculated after every session</p><h1>Records &amp; awards</h1>
    ${otdCard}
    <div class="award-strip">${overall}</div>
    <div class="pills tabs" role="group" aria-label="Sport" style="margin-top:20px">${tabs}</div>
    <section class="card" style="margin-top:16px"><h2>${SPORT_NAMES[sp]} records</h2><p class="mut" style="margin:6px 0 4px;font-size:15px">${sp === 'fantasy' ? 'Tap a week to open the matchup. Crew only, since 2020.' : 'Tap a date to open the game.'}</p><div class="recs">${recs}</div></section>
    ${awards ? `<section class="card" style="margin-top:20px"><h2>${SPORT_NAMES[sp]} awards</h2><p class="mut" style="margin:6px 0 4px;font-size:15px">${sp === 'fantasy' ? 'You need one full regular season.' : 'You need at least 40% as many games as whoever played the most.'}</p><div class="awards">${awards}</div></section>` : ''}
    <section class="card" style="margin-top:20px"><h2>Streaks</h2>${heat ? `<p style="margin:8px 0 4px">${heat}</p>` : ''}
      <div class="scroll"><table style="margin-top:8px"><thead><tr><th scope="col">Player</th><th scope="col">Last 5</th><th scope="col" class="num">Now</th><th scope="col" class="num hide-sm">Longest W</th><th scope="col" class="num hide-sm">Longest L</th></tr></thead><tbody>${streakRows}</tbody></table></div></section></section>`;
}

/* ---------- Rivalries: any two players, against each other or as teammates ---------- */
const rivHref = (a, b, sport = 'all', mode = 'vs') => `#rivals/${D.players[a].slug}/${D.players[b].slug}/${sport}/${mode}`;
function viewRivals(path) {
  const names = Object.keys(D.players).sort();
  const bySlug = (s) => Object.values(D.players).find((p) => p.slug === s);
  const [sa, sb, sp, md] = (path || '').split('/');
  let a = sa && bySlug(sa) ? bySlug(sa).name : null, b = sb && bySlug(sb) ? bySlug(sb).name : null;
  if (!a || !b || a === b) { const top = I.topRivalries('all', 1)[0]; a = a && a !== (top && top.b) ? a : top.a; b = b && b !== a ? b : (top.a === a ? top.b : top.a); }
  const shared = sportKeys().filter((k) => D.players[a].sports[k] && D.players[b].sports[k]);
  const sport = shared.includes(sp) ? sp : 'all';
  const fx = sport === 'fantasy'; // always against each other: nobody shares a fantasy team
  const mode = md === 'with' && !fx ? 'with' : 'vs', vs = mode === 'vs';
  const r = I.rivalry(a, b, sport, mode), n = r.w + r.l;
  const sname = sport === 'all' ? 'All sports' : SPORT_NAMES[sport];
  const opt = (sel, other) => names.filter((x) => x !== other).map((x) => `<option value="${esc(D.players[x].slug)}"${x === sel ? ' selected' : ''}>${esc(x)}</option>`).join('');
  const pill = (href, label, on) => `<a class="pill" href="${href}"${on ? ' aria-current="page"' : ''} data-rvnav="1">${label}</a>`;
  const picker = `<section class="card rv-pick">
    <div class="rv-pair"><label class="rv-sel"><span class="mlab">Player</span><select data-rv="a" aria-label="First player">${opt(a, b)}</select></label>
      <a class="rv-swap" href="${rivHref(b, a, sport, mode)}" data-rvnav="1" aria-label="Swap ${esc(a)} and ${esc(b)}"><span aria-hidden="true">⇄</span></a>
      <label class="rv-sel"><span class="mlab">and</span><select data-rv="b" aria-label="Second player">${opt(b, a)}</select></label></div>
    <div class="rv-opts"><div class="pills mp" role="group" aria-label="Sport">${pill(rivHref(a, b, 'all', mode), 'All sports', sport === 'all')}${shared.map((k) => pill(rivHref(a, b, k, mode), SPORT_NAMES[k], sport === k)).join('')}</div>
      ${fx ? '' : `<div class="pills" role="group" aria-label="Against or together">${pill(rivHref(a, b, sport, 'vs'), 'Against', vs)}${pill(rivHref(a, b, sport, 'with'), 'Together', !vs)}</div>`}</div></section>`;
  // the scoreboard
  const inSport = sport === 'all' ? '' : ' in ' + sportWord(sport);
  const line = !n ? (vs ? `${esc(a)} and ${esc(b)} haven't played each other${inSport} yet.` : `${esc(a)} and ${esc(b)} haven't been teammates${inSport} yet.`)
    : vs ? `${r.w === r.l ? `Dead even after ${n}.` : `${esc(r.w > r.l ? a : b)} leads by ${Math.abs(r.w - r.l)}.`} ${esc(a)} wins ${Math.round(100 * r.w / n)}% of the time.`
    : `Together they win ${Math.round(100 * r.w / n)}% of the time.`;
  const streak = Math.abs(r.current) >= 2 ? (vs ? `${esc(r.current > 0 ? a : b)} has won the last ${Math.abs(r.current)}` : `${r.current > 0 ? 'Won' : 'Lost'} their last ${Math.abs(r.current)} together`) : '';
  const share = n ? Math.round(100 * r.w / n) : 50;
  const tile = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;
  const tiles = `<div class="rv-tiles">${tile(r.close.w + r.close.l ? `${r.close.w}–${r.close.l}` : '—', vs ? `${esc(a)} in close games` : 'in close games')}${fx ? tile(r.post, 'in the postseason') : tile(r.ot, r.ot === 1 ? 'overtime' : 'overtimes')}${tile(r.current ? (r.current > 0 ? 'W' : 'L') + Math.abs(r.current) : '—', vs ? `${esc(a)}'s streak` : 'current streak')}${tile(r.last ? dateTxt(r.last) : '—', 'last played')}</div>`;
  const board = `<section class="card rv-score main-col"><div class="rv-top"><span class="rv-k">${n} game${n === 1 ? '' : 's'} · ${sname}</span><span class="rv-k">${vs ? 'Against each other' : 'As teammates'}</span></div>
    <div class="rv-nums"><div><b>${r.w}</b><span>${vs ? plink(a) : 'Wins'}</span></div><i aria-hidden="true"></i><div><b>${r.l}</b><span>${vs ? plink(b) : 'Losses'}</span></div></div>
    ${n ? `<div class="rv-bar" role="img" aria-label="${esc(a)} ${share}%"><div style="width:${share}%"></div></div>` : ''}
    <p class="rv-line">${!vs && n ? `${plink(a)} &amp; ${plink(b)}. ` : ''}${line}${streak ? ` ${streak}.` : ""}</p>
    ${n ? tiles + `<p class="rv-fine">Close means decided by ${fx ? '5 points or less' : FV && sport === 'all' ? '2 or less, 1 goal in Rocket League or 5 points in fantasy' : '2 or less, or by 1 goal in Rocket League'}.</p>` : ''}</section>`;
  const sportRows = r.bySport.map((x) => { const t = x.w + x.l; return `<div class="rv-sp"><div class="rv-sph">${chip(x.sport)}<b>${x.w}–${x.l}</b></div><div class="rv-bar sm"><div style="width:${Math.round(100 * x.w / t)}%"></div></div></div>`; }).join('');
  const side1 = `<aside class="side-col"><section class="card"><h2>${vs ? 'By sport' : 'Together, by sport'}</h2>
      <div class="legend" style="margin:8px 0 2px"><span><i class="sw" style="background:var(--blue)"></i>${vs ? esc(a) : 'Wins'}</span><span><i class="sw" style="background:var(--orange)"></i>${vs ? esc(b) : 'Losses'}</span></div>
      ${sportRows || '<p class="mut" style="margin:10px 0 0">No games yet.</p>'}</section></aside>`;
  // game log, from the first player's side
  const log = gameList(r.list.slice().reverse().map((x) => {
    const g = x.g, mates = x.team.filter((m) => m !== a && (vs || m !== b));
    const withTxt = mates.length ? `with ${mates.map(esc).join(', ')} ` : '';
    return `<a class="game" href="${gameHref(g)}" style="text-decoration:none"><span class="wl ${x.won ? 'w' : 'l'}">${x.won ? 'W' : 'L'}</span>
      <span class="who"><span style="display:block;font-weight:600">${withTxt}vs ${teamCommas(x.opp)}</span><span class="mut" style="font-size:13px">${esc(SPORT_NAMES[g.sport])} · ${dateTxt(g)} · ${esc(gameLabel(g))}${!isFx(g) && g.raw.overtime ? ' · OT' : ''}${r.close.list.includes(x) ? ' · close' : ''}</span></span>
      <span class="sc">${scoreTxt(x)}</span></a>`;
  }), 10);
  const big = (x, who) => x ? `<a class="rv-big" href="${gameHref(x.g)}"><span class="mut">${esc(who)}'s biggest win</span><b>${scoreTxt(x.won ? x : { g: x.g, mine: x.theirs, theirs: x.mine })}</b><span class="mut">${esc(SPORT_NAMES[x.g.sport])} · ${dateTxt(x.g)} · ${esc(gameLabel(x.g))}</span></a>` : '';
  const otherN = r.other.w + r.other.l;
  const flip = fx ? '' : `<section class="card rv-flip"><h3>${vs ? 'What about as teammates?' : 'And against each other?'}</h3>
    <p style="margin:8px 0 14px">${otherN ? (vs ? `${esc(a)} and ${esc(b)} are <b>${r.other.w}–${r.other.l}</b> on the same team${sport === 'all' ? '' : ' in ' + sportWord(sport)}.` : `Head to head, ${esc(a)} is <b>${r.other.w}–${r.other.l}</b> against ${esc(b)}${sport === 'all' ? '' : ' in ' + sportWord(sport)}.`) : (vs ? 'They haven\'t been on the same team yet.' : 'They haven\'t played each other yet.')}</p>
    ${otherN ? `<a class="pill rv-go" href="${rivHref(a, b, sport, vs ? 'with' : 'vs')}" data-rvnav="1">See ${vs ? 'them together' : 'the head-to-head'} →</a>` : ''}</section>`;
  const tops = I.topRivalries(sport, 6).map((t) => `<a class="rv-row${(t.a === a && t.b === b) || (t.a === b && t.b === a) ? ' on' : ''}" href="${rivHref(t.a, t.b, sport, 'vs')}" data-rvnav="1"><span><b>${esc(t.a)}</b> vs <b>${esc(t.b)}</b></span><span class="mut">${t.aw}–${t.bw} · ${t.n} games</span></a>`).join('');
  const side2 = `<aside class="side-col">${flip}${r.bestA || r.bestB ? `<section class="card"><h2>Biggest wins</h2>${vs ? big(r.bestA, a) + big(r.bestB, b) : big(r.bestA, a + ' & ' + b)}</section>` : ''}
    <section class="card"><h2>Most-played rivalries</h2><p class="mut" style="margin:6px 0 6px;font-size:14px">${sname}, by games against each other.</p>${tops}</section></aside>`;
  return `<section class="fade"><p class="kick">Head to head · any two players</p><h1>Rivalries</h1>${picker}
    <div class="row rv-grid">${board}${side1}</div>
    <div class="row rv-grid"><section class="card main-col"><div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:baseline"><h2>Every game</h2>${log ? `<span class="badge blue">From ${esc(a)}'s side</span>` : ''}</div>
      ${log ? `<p class="mut" style="margin:6px 0 4px;font-size:15px">Newest first. Scores show ${esc(a)}'s team first. Tap a game to open it.</p>` : ''}${log || `<p class="mut" style="margin:8px 0 0">No games ${vs ? 'against each other' : 'together'} yet.</p>`}</section>${side2}</div></section>`;
}

/* ---------- Players ---------- */
function viewPlayers() {
  const list = Object.values(D.players).sort((a, b) => b.titles.length - a.titles.length || (b.w / (b.w + b.l || 1)) - (a.w / (a.w + a.l || 1)));
  const cards = list.map((p) => {
    const st = I.streaks[p.name].all;
    // their two best sports, by how high they rank in each (rank out of field size)
    const label = { pickleball: 'Pickleball', basketball: 'Basketball', rocketleague: 'Rocket League', fantasy: 'Fantasy' };
    const line = (k, s) => k === 'fantasy' ? `${rec(s)}${s.titles ? ` · ${s.titles} title${s.titles > 1 ? 's' : ''}` : ''}` : k === 'basketball' ? `${S.ppg(s).toFixed(1)} ppg` : k === 'rocketleague' ? `${Math.round(S.avgScore(s))} avg · ${rec(s)}` : rec(s);
    const top = Object.entries(p.sports).filter(([k, s]) => label[k] && s.rank)
      .sort((x, y) => x[1].rank / x[1].of - y[1].rank / y[1].of || (y[1].w + y[1].l) - (x[1].w + x[1].l)).slice(0, 2);
    const tiles = top.map(([k, s]) => `<div class="c-${k}"><span class="sp">${label[k]}</span><b>#${s.rank}<small> of ${s.of}</small></b><span class="ln">${line(k, s)}</span></div>`).join('');
    return `<a class="pcard" href="#player-${esc(p.slug)}"><div style="display:flex;gap:14px;align-items:center"><span class="av">${esc(p.initials)}</span>
      <div><div class="big" style="font-size:26px">${esc(p.name)}</div><div class="mut" style="font-size:14px;margin-top:4px">${rec(p)} overall${p.titles.length ? ` · ${p.titles.length} title${p.titles.length > 1 ? 's' : ''}` : ''}</div></div></div>
      <div class="pform">${formDots(st.form)}<span class="mut">${streakWords(st.current)}</span></div>
      <div class="mini${top.length < 2 ? ' one' : ''}">${tiles}</div></a>`;
  }).join('');
  return `<section class="fade"><p class="kick">${list.length} players · champions first, then win rate</p><h1>The Skibidi crew</h1><div class="grid3 crew">${cards}</div></section>`;
}

/* ---------- One player ---------- */
function cardFoot(p, sport) {
  const x = rating(sport, p.name), st = I.streaks[p.name][sport];
  if (!x || !st) return '';
  return `<div class="cfoot"><span><b>${Math.round(x.now)}</b> rating ${delta(x.lastSessionDelta, x.now)}</span><span class="cf-form">${formDots(st.form)}</span></div>`;
}
function viewPlayer(path) {
  const [slug, sport, scope] = path.split('/');
  const p = Object.values(D.players).find((x) => x.slug === slug);
  if (!p) return notFound();
  if (sport) return viewPlayerSport(p, sport, scope);
  const pb = p.sports.pickleball, bb = p.sports.basketball, rl = p.sports.rocketleague, fx = p.sports.fantasy;
  const streak = (() => { const r = p.results; if (!r.length) return '—'; const last = r[r.length - 1].won; let n = 0; for (let i = r.length - 1; i >= 0 && r[i].won === last; i--) n++; return (last ? 'W' : 'L') + n; })();
  const bestPartner = (() => {
    const e = Object.entries(p.partners.pickleball || {}).filter(([, k]) => k.w + k.l >= 2).sort((a, b) => (b[1].w / (b[1].w + b[1].l)) - (a[1].w / (a[1].w + a[1].l)) || b[1].w - a[1].w)[0];
    return e ? { name: e[0], rec: `${e[1].w}–${e[1].l}` } : null;
  })();
  const cards = [
    pb ? `<a class="sport c-pickleball sport-link" href="${sportHref(p, 'pickleball')}"><div style="display:flex;justify-content:space-between;gap:12px"><h2>Pickleball</h2><span class="place">#${pb.rank}</span></div>
      <p class="mut" style="margin:0">of ${pb.of} by win %${(() => { const n = p.titles.filter((t) => t.sport === 'pickleball').length; return n ? ` · ${n} title${n > 1 ? 's' : ''}` : ''; })()}</p>
      <div class="trio"><div><b>${rec(pb)}</b><span class="mut">record</span></div><div><b>${signed(pb.pf - pb.pa)}</b><span class="mut">point diff</span></div><div><b>${bestPartner ? esc(bestPartner.name) : '—'}</b><span class="mut">${bestPartner ? 'best partner, <span style="white-space:nowrap">' + bestPartner.rec + '</span>' : 'best partner'}</span></div></div>${cardFoot(p, 'pickleball')}<span class="more">All pickleball stats →</span></a>` : '',
    bb ? `<a class="sport c-basketball sport-link" href="${sportHref(p, 'basketball')}"><div style="display:flex;justify-content:space-between;gap:12px"><h2>Basketball</h2><span class="place">#${bb.rank}</span></div>
      <p class="mut" style="margin:0">of ${bb.of} by points per game</p>
      <div class="trio"><div><b>${S.ppg(bb).toFixed(1)}</b><span class="mut">pts / game</span></div><div><b>${bb.fga ? Math.round(100 * bb.fgm / bb.fga) + '%' : '—'}</b><span class="mut">FG %</span></div><div><b>${bb.best}</b><span class="mut">best game</span></div></div>${cardFoot(p, 'basketball')}<span class="more">All basketball stats →</span></a>` : '',
    rl ? `<a class="sport c-rocketleague sport-link" href="${sportHref(p, 'rocketleague')}"><div style="display:flex;justify-content:space-between;gap:12px"><h2>Rocket League</h2><span class="place">#${rl.rank}</span></div>
      <p class="mut" style="margin:0">of ${rl.of} by avg score · ${rec(rl)}${rl.mvps ? ` · ${rl.mvps} MVP${rl.mvps > 1 ? 's' : ''}` : ''}</p>
      <div class="trio"><div><b>${Math.round(S.avgScore(rl))}</b><span class="mut">avg score</span></div><div><b>${rl.goals}</b><span class="mut">goals</span></div><div><b>${rl.saves}</b><span class="mut">saves</span></div></div>${cardFoot(p, 'rocketleague')}<span class="more">All Rocket League stats →</span></a>`
    : '',
    fx ? `<a class="sport c-fantasy sport-link" href="${sportHref(p, 'fantasy')}"><div style="display:flex;justify-content:space-between;gap:12px"><h2>Fantasy</h2><span class="place">#${fx.rank}</span></div>
      <p class="mut" style="margin:0">of ${fx.of} by win %${fx.titles ? ` · ${fx.titles} title${fx.titles > 1 ? 's' : ''}` : ''}</p>
      <div class="trio"><div><b>${rec(fx)}</b><span class="mut">record</span></div><div><b>${fx.ppg.toFixed(1)}</b><span class="mut">pts / game</span></div><div><b>${Math.round(fx.high)}</b><span class="mut">best week</span></div></div>${cardFoot(p, 'fantasy')}<span class="more">All fantasy stats →</span></a>` : ''
  ].join('');
  const h2h = Object.entries(p.h2h).sort((a, b) => (b[1].w + b[1].l) - (a[1].w + a[1].l) || a[0].localeCompare(b[0]));
  const h2hRows = h2h.map(([o, h]) => {
    const edge = h.w > h.l ? `<span style="color:var(--link);font-weight:700">${esc(p.name)}</span>` : h.w < h.l ? `<span style="color:var(--lossInk);font-weight:700">${esc(o)}</span>` : '<span class="mut">Even</span>';
    return `<tr><th scope="row" style="font-weight:600">${plink(o)}</th><td class="num">${D.players[o] ? `<a href="${rivHref(p.name, o)}" style="font-weight:800" aria-label="${esc(p.name)} vs ${esc(o)}: ${h.w}–${h.l}, see the rivalry">${h.w}–${h.l} →</a>` : `<b>${h.w}–${h.l}</b>`}</td><td>${edge}</td><td class="num mut hide-sm">${S.fmtDate(h.last)}</td></tr>`;
  }).join('');
  const recent = p.results.slice(-6).reverse().map((r) => {
    const g = r.g, link = gameHref(g);
    return `<a class="game" href="${link}" style="text-decoration:none"><span class="wl ${r.won ? 'w' : 'l'}">${r.won ? 'W' : 'L'}</span>
      <span class="who"><span style="display:block;font-weight:600">${r.team.length > 1 ? 'with ' + esc(r.team.filter((n) => n !== p.name).join(', ')) + ' ' : ''}vs ${isFx(g) ? esc(r.opp[0]) : teamCommas(r.opp)}</span><span class="mut" style="font-size:13px">${esc(SPORT_NAMES[g.sport])} · ${isFx(g) ? `${esc(gameLabel(g))} · ${g.season}` : `${esc(g.stage || 'game ' + g.num)} · ${S.fmtDate(g.date)}`}</span></span>
      <span class="sc">${scoreTxt(r)}</span></a>`;
  }).join('');
  const badges = p.badges.length ? p.badges.map((b) => `<span class="badge ${b.kind}">${esc(b.text)}</span>`).join('') : '<span class="mut">None yet. Win something.</span>';
  return `<section class="fade"><a class="back" href="#players">← All players</a>
    <div class="hero"><div style="display:flex;gap:24px;align-items:center;flex-wrap:wrap"><span class="av lg">${esc(p.initials)}</span>
      <div><p class="kick mut">Plays ${(() => { const l = Object.keys(p.sports).map((k) => (k === 'fantasy' ? 'Fantasy football' : SPORT_NAMES[k])); return l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l[0]; })()}</p><h1 style="font-size:clamp(48px,8vw,96px)">${esc(p.name)}</h1></div></div>
      <div class="stats three"><div class="stat"><b>${rec(p)}</b><span class="mut">overall record</span></div><div class="stat"><b>${pctTxt(p)}</b><span class="mut">win rate</span></div><div class="stat"><b style="color:${streak[0] === 'W' ? '#7FD69A' : '#FFB894'}">${streak}</b><span class="mut">current streak</span></div></div></div>
    <div class="grid3" style="margin-top:20px">${cards}</div>
    <div class="row"><section class="card main-col"><h2>Head-to-head</h2><p class="mut" style="margin:6px 0 8px;font-size:15px">${esc(p.name)}'s record against everyone they've played, all sports.</p>
      <div class="scroll"><table><thead><tr><th scope="col" style="width:34%">Opponent</th><th scope="col" class="num">Record</th><th scope="col">Edge</th><th scope="col" class="num hide-sm">Last met</th></tr></thead><tbody>${h2hRows}</tbody></table></div></section>
      <div class="side-col"><section class="card"><h2 style="margin-bottom:14px">Badges</h2><div class="badges">${badges}</div></section>
      <section class="card"><h2 style="margin-bottom:4px">Recent games</h2>${recent}</section></div></div></section>`;
}

/* ---------- One player, one sport: career, per session, game by game ---------- */
const sportHref = (p, sport, scope) => `#player-${p.slug}/${sport}${scope ? '/' + scope : ''}`;
const sid = (s) => s.id.toLowerCase().replace(/[^a-z0-9-]/g, '-');
const pctOf = (m, a) => a ? Math.round(100 * m / a) + '%' : '—';
const per = (n, g) => g ? (Math.round(10 * n / g) / 10).toFixed(1) : '—';
const per0 = (n, g) => g ? String(Math.round(n / g)) : '—';

function aggregate(p, sport, results) {
  const a = { g: 0, w: 0, l: 0, pf: 0, pa: 0, pts: 0, ptsG: 0, fgm: 0, fga: 0, oneM: 0, oneA: 0, twoM: 0, twoA: 0, best: 0,
    score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, mvps: 0, boost: 0, boostG: 0, rlG: 0, partners: {} };
  results.forEach((r) => {
    a.g++; r.won ? a.w++ : a.l++; { const os = r.g.overall.score, i = r.g.teams.indexOf(r.team); if (os) { a.pf += os[i]; a.pa += os[1 - i]; } }
    r.team.filter((n) => n !== p.name).forEach((m) => { const k = a.partners[m] || (a.partners[m] = { w: 0, l: 0 }); r.won ? k.w++ : k.l++; });
    const b = r.g.overall.box && r.g.overall.box[p.name];
    if (!b) return;
    if (sport === 'rocketleague') {
      a.rlG++; a.score += b.score || 0; a.goals += b.goals || 0; a.assists += b.assists || 0; a.saves += b.saves || 0;
      a.shots += b.shots || 0; a.demos += b.demos || 0; a.mvps += b.mvp ? 1 : 0;
      if (typeof b.boost_avg === 'number') { a.boost += b.boost_avg; a.boostG++; }
    } else if (sport === 'basketball') {
      if (typeof b.points === 'number') { a.pts += b.points; a.ptsG++; a.best = Math.max(a.best, b.points); }
      if (typeof b.fga === 'number') { a.fgm += b.fgm; a.fga += b.fga; a.oneM += b.one_made; a.oneA += b.one_attempted; a.twoM += b.two_made; a.twoA += b.two_attempted; }
    }
  });
  return a;
}

// [big value, label, small line]
function sportTiles(sport, a) {
  if (sport === 'rocketleague') return [
    [rec(a), 'record', `${pctTxt(a)} win rate`],
    [per0(a.score, a.rlG), 'avg score', `${a.score} total`],
    [a.goals, 'goals', `${per(a.goals, a.rlG)} a game`],
    [a.assists, 'assists', `${per(a.assists, a.rlG)} a game`],
    [a.saves, 'saves', `${per(a.saves, a.rlG)} a game`],
    [a.shots, 'shots', `${pctOf(a.goals, a.shots)} scored`],
    [a.demos, 'demos', `${per(a.demos, a.rlG)} a game`],
    [a.mvps, 'MVPs', `in ${a.rlG} game${a.rlG === 1 ? '' : 's'}`],
    [a.boostG ? (a.boost / a.boostG).toFixed(1) : '—', 'avg boost', 'held per game'],
  ];
  if (sport === 'basketball') return [
    [rec(a), 'record', `${pctTxt(a)} win rate`],
    [per(a.pts, a.ptsG), 'points a game', a.ptsG ? `${a.pts} total` : 'not logged'],
    [a.fga ? `${a.fgm}/${a.fga}` : '—', 'field goals', `${pctOf(a.fgm, a.fga)} FG`],
    [a.oneA ? `${a.oneM}/${a.oneA}` : '—', '1s made', pctOf(a.oneM, a.oneA)],
    [a.twoA ? `${a.twoM}/${a.twoA}` : '—', '2s made', pctOf(a.twoM, a.twoA)],
    [a.ptsG ? a.best : '—', 'best game', 'points'],
  ];
  const bp = Object.entries(a.partners).filter(([, k]) => k.w + k.l >= 2).sort((x, y) => y[1].w / (y[1].w + y[1].l) - x[1].w / (x[1].w + x[1].l) || y[1].w - x[1].w)[0];
  return [
    [rec(a), 'record', `${pctTxt(a)} win rate`],
    [`${a.pf}–${a.pa}`, 'points', `${per(a.pf, a.g)} a game`],
    [signed(a.pf - a.pa), 'point diff', `${signed(+(((a.pf - a.pa) / (a.g || 1))).toFixed(1))} a game`],
    [bp ? esc(bp[0]) : '—', 'best partner', bp ? `${bp[1].w}–${bp[1].l} together` : 'needs 2+ games together'],
  ];
}

function sessionCols(sport) {
  if (sport === 'rocketleague') return [['Games', (a) => a.g], ['Record', rec], ['Avg score', (a) => per0(a.score, a.rlG)], ['Goals', (a) => a.goals], ['Assists', (a) => a.assists], ['Saves', (a) => a.saves], ['MVPs', (a) => a.mvps || '']];
  if (sport === 'basketball') return [['Games', (a) => a.g], ['Record', rec], ['Pts', (a) => (a.ptsG ? a.pts : '—')], ['PPG', (a) => per(a.pts, a.ptsG)], ['FG', (a) => a.fga ? `${a.fgm}/${a.fga}` : '—'], ['FG %', (a) => pctOf(a.fgm, a.fga)]];
  return [['Games', (a) => a.g], ['Record', rec], ['Points', (a) => `${a.pf}–${a.pa}`], ['Diff', (a) => signed(a.pf - a.pa)]];
}

function gameRow(p, sport, r) {
  const g = r.g, b = (g.box && g.box[p.name]) || {};
  const link = gameHref(g);
  const mates = r.team.filter((n) => n !== p.name);
  const who = `<a href="${link}" style="font-weight:700">${S.fmtDate(g.date)} · ${esc(gameLabel(g))}</a><div class="mut" style="font-size:12px">${mates.length ? 'with ' + esc(mates.join(', ')) + ' · ' : ''}vs ${teamCommas(r.opp)}</div>`;
  const res = `<span class="wl ${r.won ? 'w' : 'l'}" style="display:inline-grid;width:26px;height:26px;font-size:12px;margin-right:6px">${r.won ? 'W' : 'L'}</span>${r.mine}–${r.theirs}`;
  let cells = [];
  if (sport === 'rocketleague') cells = [b.score ?? '—', b.goals ?? '—', b.assists ?? '—', b.saves ?? '—', b.shots ?? '—', b.demos ?? '—', typeof b.boost_avg === 'number' ? b.boost_avg.toFixed(1) : '—', b.mvp ? '<span class="chip" style="background:var(--gold);color:#1B1D22;padding:3px 8px;font-size:11px">MVP</span>' : ''];
  const conv = converted(g) && g.overall.box && g.overall.box[p.name];
  if (sport === 'basketball') cells = [conv ? `${conv.points}</b><div class="mut" style="font-size:12px">${b.points} in 2s and 3s</div><b>` : b.points ?? '—', typeof b.fga === 'number' ? `${b.fgm}/${b.fga}` : '—', typeof b.fga === 'number' ? pctOf(b.fgm, b.fga) : (b.fg_percent_displayed != null ? b.fg_percent_displayed + '%' : '—'), typeof b.one_attempted === 'number' ? `${b.one_made}/${b.one_attempted}` : '—', typeof b.two_attempted === 'number' ? `${b.two_made}/${b.two_attempted}` : '—'];
  return `<tr><th scope="row" style="font-weight:400">${who}</th><td class="num" style="white-space:nowrap">${res}</td>${cells.map((c, i) => `<td class="num">${i === 0 ? `<b>${c}</b>` : c}</td>`).join('')}</tr>`;
}
function gameCard(p, sport, r) {
  const g = r.g, b = (g.box && g.box[p.name]) || {};
  const link = gameHref(g);
  const mates = r.team.filter((n) => n !== p.name);
  let line = '';
  if (sport === 'rocketleague') line = `<b>${b.score ?? '—'}</b> score · ${b.goals ?? 0}G ${b.assists ?? 0}A ${b.saves ?? 0}Sv ${b.shots ?? 0}Sh · ${b.demos ?? 0} demo${b.demos === 1 ? '' : 's'}${typeof b.boost_avg === 'number' ? ` · ${b.boost_avg.toFixed(0)} boost` : ''}`;
  const conv = converted(g) && g.overall.box && g.overall.box[p.name];
  if (sport === 'basketball' && !g.box) line = '<span class="mut">Points not logged</span>';
  else if (sport === 'basketball') line = `<b>${conv ? conv.points : b.points ?? '—'}</b> pts${conv ? ` (${b.points} in 2s and 3s)` : ''}${typeof b.fga === 'number' ? ` · ${b.fgm}/${b.fga} FG · 1s ${b.one_made}/${b.one_attempted} · 2s ${b.two_made}/${b.two_attempted}` : ''}`;
  return `<a class="gcard" href="${link}"><div class="gtop"><span style="font-weight:800">${S.fmtDate(g.date)} · ${esc(gameLabel(g))}</span>${b.mvp ? '<span class="chip" style="background:var(--gold);color:#1B1D22;padding:3px 8px;font-size:11px">MVP</span>' : ''}<span class="gres"><span class="wl ${r.won ? 'w' : 'l'}" style="display:inline-grid;width:24px;height:24px;font-size:11px">${r.won ? 'W' : 'L'}</span>${r.mine}–${r.theirs}</span></div>
    <div class="mut" style="font-size:13px">${mates.length ? 'with ' + esc(mates.join(', ')) + ' · ' : ''}vs ${teamCommas(r.opp)}</div>${line ? `<div style="font-size:14px;margin-top:4px">${line}</div>` : ''}</a>`;
}
const gameCols = { rocketleague: ['Score', 'G', 'A', 'Sv', 'Sh', 'Demos', 'Boost', ''], basketball: ['Pts', 'FG', 'FG %', '1s', '2s'], pickleball: [] };

function ratingCard(p, sport, cur) {
  const x = rating(sport, p.name), st = I.streaks[p.name][sport];
  if (!x || !x.history.length) return '';
  const inScope = cur ? x.history.filter((h) => h.g.session === cur) : null;
  const change = inScope ? rdiff(inScope[inScope.length - 1].rating, inScope.reduce((s, h) => s + h.delta, 0)) : Math.round(x.now) - I.ratings.START;
  const field = Object.entries(I.ratings.R[sport]).filter(([n]) => D.players[n]).sort((m, n) => n[1].now - m[1].now);
  const place = field.findIndex(([n]) => n === p.name) + 1;
  const stat = (v, l) => `<div><b>${v}</b><span class="mut">${l}</span></div>`;
  requestAnimationFrame(() => drawRating(sport, p.name, cur));
  return `<section class="card" style="margin-top:20px"><div style="display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:baseline"><h2>Rating</h2><span class="mut" style="font-size:14px">#${place} of ${field.length} in ${SPORT_NAMES[sport]}</span></div>
    <div class="rstats">${stat(Math.round(x.now), 'now')}${stat(`<span class="${change >= 0 ? 'upc' : 'dnc'}">${change >= 0 ? '+' : '−'}${Math.abs(Math.round(change))}</span>`, cur ? (isFx(cur) ? 'that season' : 'that day') : 'all-time')}${stat(Math.round(x.peak), 'peak')}${stat(st.current ? (st.current > 0 ? 'W' : 'L') + Math.abs(st.current) : '—', 'current streak')}${stat(st.longestWin, 'longest win streak')}</div>
    <div class="flowwrap" style="margin-top:12px"><svg id="rchart" width="100%" height="240" tabindex="0" aria-label="${esc(p.name)}'s ${SPORT_NAMES[sport]} rating after each of ${x.history.length} games. Use the arrow keys to step through games."></svg><div id="rtip" class="flowtip" role="status" aria-live="polite" hidden></div></div>
    <p class="mut flowhint">Filled dots are wins, open dots are losses.${cur ? ` The shaded stretch is ${dateTxt(cur)}.` : ''} Tap or hover to see any game.</p></section>`;
}

let rateObs = null;
function drawRating(sport, name, cur) {
  const svg = document.getElementById('rchart'), tip = document.getElementById('rtip');
  if (!svg) return;
  const hist = rating(sport, name).history;
  const vals = [I.ratings.START, ...hist.map((h) => h.rating)];
  let geo = null, at = -1;
  const show = (k) => {
    if (!geo || k < 0 || k >= hist.length) return;
    at = k;
    const h = hist[k], g = h.g, px = geo.x(k + 1), py = geo.y(h.rating);
    const mine = g.teams.findIndex((t) => t.includes(name));
    const sc = scoreTxt({ g, mine: g.score && g.score[mine], theirs: g.score && g.score[1 - mine] });
    const mates = g.teams[mine].filter((n) => n !== name), opp = g.teams[1 - mine];
    svg.querySelector('#rhov').style.display = '';
    const l = svg.querySelector('#rhl'); l.setAttribute('x1', px); l.setAttribute('x2', px);
    const c = svg.querySelector('#rhc'); c.setAttribute('cx', px); c.setAttribute('cy', py);
    tip.innerHTML = `<div class="ft-who"><b>${h.won ? 'Win' : 'Loss'} ${sc}</b> · ${dateTxt(g)}, ${esc(gameLabel(g).toLowerCase())}</div>
      <div class="ft-score">${Math.round(h.rating)} <span style="font-size:14px;color:${h.delta >= 0 ? '#7FD69A' : '#FFB894'}">${rdiff(h.rating, h.delta) >= 0 ? '+' : '−'}${Math.abs(rdiff(h.rating, h.delta))}</span></div>
      <div class="ft-note">${mates.length ? 'with ' + esc(mates.join(', ')) + ' ' : ''}vs ${esc(opp.join(', '))}</div>`;
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    tip.style.left = Math.max(0, Math.min(svg.clientWidth - tw, px - tw / 2)) + 'px';
    tip.style.top = (py - th - 14 < 0 ? py + 14 : py - th - 14) + 'px';
  };
  const hide = () => { at = -1; tip.hidden = true; const g = svg.querySelector('#rhov'); if (g) g.style.display = 'none'; };
  const pick = (ev) => {
    if (!geo) return;
    const px = ev.clientX - svg.getBoundingClientRect().left;
    show(Math.max(0, Math.min(hist.length - 1, Math.round(geo.inv(px)) - 1)));
  };
  svg.onpointermove = pick; svg.onpointerdown = pick;
  svg.onpointerleave = (ev) => { if (ev.pointerType === 'mouse') hide(); };
  svg.onkeydown = (ev) => {
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') { ev.preventDefault(); show(at < 0 ? hist.length - 1 : Math.max(0, Math.min(hist.length - 1, at + (ev.key === 'ArrowRight' ? 1 : -1)))); }
    if (ev.key === 'Escape') hide();
  };
  svg.onblur = hide;
  const draw = () => {
    const W = svg.clientWidth || 600, H = 240, padL = 44, padR = 14, padT = 26, padB = 14;
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const pad = Math.max(10, (hi - lo) * 0.12); lo -= pad; hi += pad;
    const step = [5, 10, 25, 50, 100, 200].find((s) => (hi - lo) / s <= 5) || 200;
    const n = vals.length - 1 || 1;
    const x = (i) => padL + (W - padL - padR) * i / n;
    const y = (v) => padT + (H - padT - padB) * (hi - v) / (hi - lo);
    geo = { x, y, inv: (px) => (px - padL) / (W - padL - padR) * n };
    const ticks = [];
    for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(t);
    // session dividers + date labels (skipped when they'd overlap)
    let marks = '', labelEnd = -1e9;
    hist.forEach((hh, k) => {
      if (k && hh.g.session === hist[k - 1].g.session) return;
      const sx = k ? (x(k) + x(k + 1)) / 2 : x(0);
      if (k) marks += `<line x1="${sx}" x2="${sx}" y1="${padT - 6}" y2="${H - padB}" stroke="currentColor" opacity=".12"></line>`;
      const lab = dateTxt(hh.g), wide = lab.length * 6.2;
      if (sx > labelEnd && sx + 4 + wide < W) { marks += `<text x="${sx + 4}" y="${padT - 10}" font-size="11" fill="currentColor" opacity=".6">${lab}</text>`; labelEnd = sx + wide + 8; }
    });
    let shade = '';
    if (cur) {
      const ks = hist.map((hh, k) => (hh.g.session === cur ? k : -1)).filter((k) => k >= 0);
      if (ks.length) { const x0 = (x(ks[0]) + x(ks[0] + 1)) / 2 - (ks[0] ? 0 : (x(1) - x(0)) / 2), x1 = ks[ks.length - 1] === hist.length - 1 ? x(n) : (x(ks[ks.length - 1] + 1) + x(ks[ks.length - 1] + 2)) / 2; shade = `<rect x="${x0}" y="${padT - 6}" width="${x1 - x0}" height="${H - padT - padB + 6}" fill="currentColor" opacity=".07"></rect>`; }
    }
    const line = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    const base = lo < I.ratings.START && hi > I.ratings.START ? `<line x1="${padL}" x2="${W - padR}" y1="${y(I.ratings.START)}" y2="${y(I.ratings.START)}" stroke="currentColor" opacity=".35" stroke-dasharray="4 4"></line>` : '';
    const dotR = n > 40 ? 2.4 : 3.4;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = `${shade}${ticks.map((t) => `<line x1="${padL}" x2="${W - padR}" y1="${y(t)}" y2="${y(t)}" stroke="currentColor" opacity=".08"></line><text x="${padL - 8}" y="${y(t) + 4}" text-anchor="end" font-size="11" fill="currentColor" opacity=".6">${t}</text>`).join('')}
      ${base}${marks}
      <polyline points="${line}" fill="none" style="stroke:var(--link)" stroke-width="2.5" stroke-linejoin="round"></polyline>
      ${hist.map((hh, k) => `<circle cx="${x(k + 1).toFixed(1)}" cy="${y(hh.rating).toFixed(1)}" r="${dotR}" style="${hh.won ? 'fill:var(--link)' : 'fill:var(--card);stroke:var(--link)'}" stroke-width="1.6"></circle>`).join('')}
      <g id="rhov" style="display:none"><line id="rhl" y1="${padT - 6}" y2="${H - padB}" stroke="currentColor" opacity=".35" stroke-dasharray="3 3"></line><circle id="rhc" r="6.5" style="fill:var(--link);stroke:var(--card)" stroke-width="2.5"></circle></g>`;
  };
  if (rateObs) rateObs.disconnect();
  rateObs = new ResizeObserver(() => { const keep = at; draw(); if (keep >= 0) show(keep); else hide(); });
  rateObs.observe(svg);
}

const FIRST_GAMES = 10; // on a player's game log; the rest sit behind "Show all"
// the row of sports in a player's sport page header
function sportSwitcher(p, sport) {
  const l = Object.keys(p.sports).filter((k) => SPORT_NAMES[k]);
  return l.length > 1 ? `<div class="pills" role="group" aria-label="Sport" style="display:inline-flex">${l.map((k) => `<a class="pill" href="${sportHref(p, k)}"${k === sport ? ' aria-current="page"' : ''} style="display:inline-flex;align-items:center;text-decoration:none">${SPORT_NAMES[k]}</a>`).join('')}</div>` : '';
}
function viewPlayerSport(p, sport, scope) {
  if (sport === 'fantasy' && p.sports.fantasy) return FV.player(p, scope);
  const all = p.results.filter((r) => r.g.sport === sport);
  if (!all.length) return notFound();
  const sessions = [];
  all.forEach((r) => { if (!sessions.includes(r.g.session)) sessions.push(r.g.session); });
  const cur = sessions.find((s) => sid(s) === scope);
  const shown = cur ? all.filter((r) => r.g.session === cur) : all;
  const a = aggregate(p, sport, shown);
  const ps = p.sports[sport];
  const switcher = sportSwitcher(p, sport);
  const scopes = [['', 'Career'], ...sessions.slice().reverse().map((s) => [sid(s), S.fmtDate(s.date)])];
  // a handful of dates fit as buttons; more than that becomes a dropdown
  const scopeBar = scopes.length > 6 ? `<label class="rv-sel scope"><span class="mlab">Show stats for</span><select data-scope>${scopes.map(([k, l]) => `<option value="${sportHref(p, sport, k)}"${(cur ? sid(cur) : '') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`
    : `<div class="pills tabs" role="group" aria-label="Show stats for">${scopes.map(([k, l]) => `<a class="pill" href="${sportHref(p, sport, k)}"${(cur ? sid(cur) : '') === k ? ' aria-current="page"' : ''} style="display:inline-flex;align-items:center;text-decoration:none">${l}</a>`).join('')}</div>`;
  const tiles = sportTiles(sport, a).map(([v, l, s]) => `<div class="tile"><b>${v}</b><span style="display:block;font-weight:700;color:var(--ink);margin-top:6px">${l}</span><span>${s}</span></div>`).join('');
  const titles = sport === 'pickleball' ? p.titles.filter((t) => t.sport === 'pickleball' && (!cur || t.date === cur.date)).length : 0;
  const scopeLine = cur ? `${S.fmtDate(cur.date)} · ${shown.length} game${shown.length > 1 ? 's' : ''}${titles ? ' · won the title' : ''}` : `${sessions.length} session${sessions.length > 1 ? 's' : ''} · ${all.length} game${all.length === 1 ? '' : 's'}${ps && ps.rank ? ` · #${ps.rank} of ${ps.of} on the leaderboard` : ''}${titles ? ` · ${titles} title${titles > 1 ? 's' : ''}` : ''}`;
  const byS = !cur && sessions.length > 1 ? (() => {
    const cols = sessionCols(sport);
    const rows = sessions.slice().reverse().map((s) => { const x = aggregate(p, sport, all.filter((r) => r.g.session === s)); return `<tr><th scope="row"><a href="${sportHref(p, sport, sid(s))}" style="font-weight:700">${S.fmtDate(s.date)}</a></th>${cols.map(([, f], i) => `<td class="num">${i === 2 ? `<b>${f(x)}</b>` : f(x)}</td>`).join('')}</tr>`; }).join('');
    return `<section class="card" style="margin-top:20px"><h2>Session by session</h2><p class="mut" style="margin:6px 0 4px;font-size:15px">Tap a date to see just that day.</p>
      <div class="scroll wide"><table><thead><tr><th scope="col">Session</th>${cols.map(([c]) => `<th scope="col" class="num">${c}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div><p class="swipe">Swipe the table for more →</p></section>`;
  })() : '';
  const gc = gameCols[sport];
  const log = `<section class="card" style="margin-top:20px"><h2>Game by game</h2><p class="mut" style="margin:6px 0 4px;font-size:15px">${cur ? S.fmtDate(cur.date) : 'Every game'}, newest first.${sport === 'pickleball' ? ' Tap a game for its page.' : ' Tap a game for the full scoreboard.'}</p>
    <div class="scroll wide glog${shown.length > FIRST_GAMES ? ' lim' : ''}"><table><thead><tr><th scope="col">Game</th><th scope="col" class="num">Result</th>${gc.map((c) => `<th scope="col" class="num">${c}</th>`).join('')}</tr></thead>
    <tbody>${shown.slice().reverse().map((r) => gameRow(p, sport, r)).join('')}</tbody></table></div><p class="swipe">Swipe the table for more →</p>
    <div class="gcards${shown.length > FIRST_GAMES ? ' lim' : ''}">${shown.slice().reverse().map((r) => gameCard(p, sport, r)).join('')}</div>${shown.length > FIRST_GAMES ? `<button class="linkbtn showall" data-glog="1">Show all ${shown.length} games</button>` : ''}</section>`;
  return `<section class="fade"><a class="back" href="#player-${esc(p.slug)}">← ${esc(p.name)}</a>
    <div class="hero sport-hero c-${sport}"><div><p class="kick" style="color:inherit;opacity:.75;font-weight:700">${esc(p.name)}</p><h1 style="font-size:clamp(44px,7vw,84px)">${SPORT_NAMES[sport]}</h1>
      <p style="margin:10px 0 0;opacity:.85">${scopeLine}</p></div>${switcher}</div>
    <div style="margin-top:20px">${scopeBar}</div>
    <div class="tiles sport-tiles" style="margin-top:16px">${tiles}</div>${ratingCard(p, sport, cur)}${byS}${log}</section>`;
}

/* ---------- One basketball game ---------- */
function analyse(g) {
  const ev = g.raw.events || [];
  let prev = [0, 0], leader = 0, changes = 0, ties = 0, big = [0, 0], led = [0, 0];
  const runs = []; let run = null;
  const pts = [{ i: 0, m: 0 }];
  ev.forEach((e, i) => {
    const s = e.score_after, d = [s[0] - prev[0], s[1] - prev[1]];
    const t = d[0] > 0 ? 0 : d[1] > 0 ? 1 : -1;
    if (t >= 0) {
      if (run && run.team === t) { run.pts += d[t]; run.end = i + 1; run.to = s.slice(); run.who[e.player] = (run.who[e.player] || 0) + d[t]; }
      else { run = { team: t, pts: d[t], start: i + 1, end: i + 1, from: prev.slice(), to: s.slice(), who: { [e.player]: d[t] } }; runs.push(run); }
      const now = s[0] > s[1] ? 1 : s[1] > s[0] ? 2 : 0;
      if (now === 0) ties++;
      if (now && leader && now !== leader) changes++;
      if (now) leader = now;
      big[0] = Math.max(big[0], s[0] - s[1]); big[1] = Math.max(big[1], s[1] - s[0]);
    }
    if (s[0] > s[1]) led[0]++; else if (s[1] > s[0]) led[1]++;
    pts.push({ i: i + 1, m: s[0] - s[1] });
    prev = s;
  });
  return { ev, pts, runs, changes, ties, big, led };
}
// links to the rest of that session's games, in number order, with this one marked. Each says who won, winner's score first
function sameNight(g) {
  const all = D.games.filter((x) => x.session === g.session && (x.winner || x === g)).sort((a, b) => a.num - b.num);
  if (all.length < 2) return '';
  const won = (x) => {
    const w = x.winner - 1, who = x.sport === 'pickleball' ? teamTxt(x.teams[w]) : esc(teamNames(x)[w]);
    return x.status === 'forfeit' || !x.score ? `${who} <b>forfeit</b>` : `${who} <b>${x.score[w]}–${x.score[1 - w]}</b>`;
  };
  return `<nav class="night" aria-label="Other games that day"><h2>Same day</h2><p class="mut">Winner and score of each game.</p><div>${all.map((x) => x === g ? `<span class="nchip on" aria-current="page">Game ${x.num}</span>`
    : `<a class="nchip" href="${gameHref(x)}">${x.num}. ${won(x)}</a>`).join('')}</div></nav>`;
}
function viewPBGame(g) {
  const kick = `Pickleball · ${S.fmtDate(g.date)} · ${g.stage ? esc(gameLabel(g)) + ' · ' : ''}game ${g.num}`;
  const back = `<a class="back" href="#matches">← All matches</a>`;
  const night = sameNight(g);
  const seed = (i) => (g.raw.seeds ? `#${g.raw.seeds[i]} seed` : '');
  if (g.status !== 'played' || !g.winner || !g.score) {
    const adv = g.status === 'forfeit' && g.winner;
    const title = adv ? `${teamTxt(g.teams[g.winner - 1])} ${g.teams[g.winner - 1].length > 1 ? 'advance' : 'advances'} by forfeit` : `${teamTxt(g.teams[0])} vs ${teamTxt(g.teams[1])}`;
    const sub = g.status === 'forfeit'
      ? `Not played. ${adv ? `${teamTxt(g.teams[2 - g.winner])} forfeited` : 'Forfeit'}${g.score ? ` (logged as ${g.score[g.winner ? g.winner - 1 : 0]}–${g.score[g.winner ? 2 - g.winner : 1]} for the bracket only)` : ''}, so it doesn't count toward ratings, records, streaks or standings.`
      : 'Never played.';
    const order = adv && g.winner === 2 ? [1, 0] : [0, 1];
    return `<section class="fade">${back}${scoreboard({ title, bar: kick, foot: (g.status === 'forfeit' ? 'Forfeit. ' : '') + sub + (g.raw.note ? ' ' + esc(g.raw.note) : ''),
      sides: order.map((i) => ({ name: stacked(g.teams[i]), under: seed(i), won: adv && i === g.winner - 1 ? 'Advances' : '' })) })}${night}</section>`;
  }
  const w = g.winner - 1, l = 1 - w, m = g.score[w] - g.score[l];
  const cols = ['var(--blue)', 'var(--orange)'];
  const head = back + scoreboard({
    title: `${teamTxt(g.teams[w])} ${g.teams[w].length > 1 ? 'win' : 'wins'} ${g.score[w]}–${g.score[l]}`, bar: kick,
    sides: [w, l].map((i) => ({ name: stacked(g.teams[i]), score: g.score[i], under: seed(i), won: i !== w ? '' : g.stage === 'final' ? 'Champions' : 'Winner' })),
    foot: dots(['Final', m === 2 ? 'Won by 2, as close as it gets' : `Won by ${m}`, g.score[l] === 0 && 'a shutout', !g.counted && 'not counted in the standings', g.raw.note && g.stage !== 'scrimmage' && esc(g.raw.note)]),
  });
  // everyone's rating before and after
  const hist = (nm) => (I.ratings.R.pickleball[nm] || { history: [] }).history.find((x) => x.g === g);
  const before = (t) => { const r = t.map(hist); return r.every(Boolean) ? Math.round(r.reduce((a, x) => a + x.rating - x.delta, 0) / r.length) : NaN; };
  const order = [g.teams[w], g.teams[l]];
  const ratings = I.ratings.deltas.get(g.id) ? ratingTable("How this game moved everyone's pickleball rating.", 'Player', order.flatMap((t, i) => S.people(t).map((nm) => { const x = hist(nm); return x ? [i, plink(nm), x.rating, x.delta] : [i, plink(nm)]; }))) : '';
  // how each pair has done together, and how often these two teams have met
  const key = (t) => t.slice().sort().join('|');
  const pairRec = (t) => {
    const games = D.games.filter((x) => x.sport === 'pickleball' && x.counted && x.winner && x.status === 'played' && x.teams.some((tt) => key(tt) === key(t)));
    const wins = games.filter((x) => key(x.teams[x.winner - 1]) === key(t)).length;
    return { w: wins, l: games.length - wins };
  };
  // the same two players' games that day
  const day = (t) => D.games.filter((x) => x.session === g.session && x.winner && x.status === 'played' && x.score && x.teams.some((tt) => key(tt) === key(t)));
  const days = order.map(day), alone = days.every((d) => d.length < 2);
  const bars = compare([['Points this game', g.score[w], g.score[l]],
    !alone && ['Wins that day', ...days.map((d, i) => d.filter((x) => key(x.teams[x.winner - 1]) === key(order[i])).length)],
    !alone && ['Points that day', ...days.map((d, i) => d.reduce((a, x) => a + x.score[x.teams.findIndex((tt) => key(tt) === key(order[i]))], 0))],
    [`${order.some((t) => t.length > 1) ? 'Average rating' : 'Rating'} going in`, ...order.map(before)]]);
  const met = D.games.filter((x) => x.sport === 'pickleball' && x.winner && x.status === 'played' && [0, 1].every((i) => x.teams.some((tt) => key(tt) === key(g.teams[i]))));
  const metW = met.filter((x) => key(x.teams[x.winner - 1]) === key(g.teams[w])).length;
  const ctx = `<section class="card"><h2>Context</h2>
    ${[w, l].map((t) => { const r = pairRec(g.teams[t]); return `<p style="margin:12px 0 0"><i class="sw" style="background:${cols[t === w ? 0 : 1]}"></i><b>${teamTxt(g.teams[t], true)}</b><br><span class="mut">${g.teams[t].length > 1 ? 'together' : 'playing alone'}: ${r.w}–${r.l} all-time</span></p>`; }).join('')}
    <p style="margin:16px 0 0" class="mut">${met.length > 1 ? `These two teams have played ${met.length === 2 ? 'twice' : met.length + ' times'}. ${metW === met.length - metW ? `The series is tied ${metW}–${metW}.` : (() => { const lt = metW > met.length - metW ? g.teams[w] : g.teams[l], hi = Math.max(metW, met.length - metW); return `${teamTxt(lt)} ${lt.length > 1 ? 'lead' : 'leads'} ${hi}–${met.length - hi}.`; })()}` : 'The only time these two teams have played each other.'}</p></section>`;
  return `<section class="fade">${head}${recordBadges(g, true)}${bars}${ratings}${ctx}
    <p class="mut" style="margin:18px 0 0;font-size:14px">Pickleball is logged by final score only, so there are no per-player stats for single games.</p>${night}</section>`;
}

function viewGame(slug) {
  const g = D.games.find((x) => gameSlug(x) === slug);
  if (!g) return notFound();
  if (g.sport === 'rocketleague') return viewRLGame(g);
  if (g.sport === 'pickleball') return viewPBGame(g);
  const names = teamNames(g), cols = ['var(--blue)', 'var(--orange)'];
  const makesOnly = g.raw.misses_tracked === false, shot = makesOnly ? 'basket' : 'shot';
  const w = g.winner - 1;
  const head = `<a class="back" href="#matches">← All matches</a>` + scoreboard({
    title: `${names[w]} wins ${g.score[w]}–${g.score[1 - w]}`, bar: `Basketball · ${S.fmtDate(g.date)} · game ${g.num}`,
    sides: [0, 1].map((i) => ({ name: names[i], under: roster(g.teams[i]), score: g.score[i], won: i === w ? 'Winner' : '' })),
    foot: dots(['Final', `Won by ${g.score[w] - g.score[1 - w]}`, g.session.format && !/final score only/i.test(g.session.format) && esc(g.session.format.replace(/ basketball/i, '')), g.raw.history_only && "history only, not in anyone's stats"]),
  });
  let flow = '', lead = g.raw.largest_leads || [NaN, NaN], run = [NaN, NaN];
  if (hasFlow(g)) {
    const a = analyse(g);
    const bigRuns = a.runs.filter((r) => r.pts >= 3).sort((x, y) => y.pts - x.pts || x.start - y.start);
    const best = [0, 1].map((t) => Math.max(0, ...a.runs.filter((r) => r.team === t).map((r) => r.pts)));
    lead = a.big; run = best;
    const maxRun = Math.max(1, ...bigRuns.map((r) => r.pts));
    const runRows = bigRuns.slice(0, 6).map((r) => {
      const who = Object.entries(r.who).sort((x, y) => y[1] - x[1]).map(([n, v]) => `${esc(n)} ${v}`).join(', ');
      return `<div class="run"><span class="chip" style="background:${cols[r.team]};color:${r.team ? '#1B1D22' : '#fff'}">${names[r.team]} ${r.pts}–0</span>
        <div><div class="bar" style="width:${Math.round(100 * r.pts / maxRun)}%;background:${cols[r.team]}"></div><div class="mut" style="font-size:14px;margin-top:6px">${r === bigRuns[0] ? '<b>Biggest run</b> · ' : ''}${r.from[0]}–${r.from[1]} → ${r.to[0]}–${r.to[1]} · ${r.start === r.end ? `${shot} ${r.start}` : `${shot}s ${r.start}–${r.end}`} · ${who}</div></div></div>`;
    }).join('');
    const total = a.ev.length || 1;
    flow = `<div class="tiles">
      <div class="tile"><b>${a.changes}</b><span>lead change${a.changes === 1 ? '' : 's'}</span></div>
      <div class="tile"><b>${a.ties}</b><span>time${a.ties === 1 ? '' : 's'} tied</span></div>
      <div class="tile"><b>${Math.round(100 * a.led[w] / total)}%</b><span>of ${shot}s with ${names[w]} ahead</span></div></div>
    <section class="card" style="margin-top:20px"><div style="display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:baseline"><h2>Score flow</h2>
      <div class="legend"><span><i class="sw" style="background:var(--blue)"></i>${names[0]} ahead</span><span><i class="sw" style="background:var(--orange)"></i>${names[1]} ahead</span></div></div>
      <p class="mut" style="margin:6px 0 12px;font-size:15px">The lead after every ${makesOnly ? 'basket' : 'shot, made or missed'}. Above the line, ${names[0]} is up; below it, ${names[1]} is.${bigRuns.length ? ' The shaded stretch is the biggest run.' : ''}</p>
      <div class="flowwrap"><svg id="flow" width="100%" height="300" tabindex="0" aria-label="Score margin after each of ${a.ev.length} ${shot}s. Use the arrow keys to step through baskets."></svg><div id="flowtip" class="flowtip" role="status" aria-live="polite" hidden></div></div>
      <p class="mut flowhint">Tap and drag, or hover, to see each basket.</p></section>
    <section class="card" style="margin-top:20px"><h2>Scoring runs</h2><p class="mut" style="margin:6px 0 4px;font-size:15px">Unanswered points, three or more in a row.</p>${runRows || '<p class="mut">No runs of 3+ points.</p>'}</section>`;
    requestAnimationFrame(() => drawFlow(a, bigRuns[0], names, makesOnly));
  } else if (!g.box && g.counted) {
    flow = `<section class="card" style="margin-top:20px"><h2>Final score only</h2><p class="mut" style="margin:6px 0 0">Nobody's points were logged for this one. It counts toward records, ratings and streaks, but not points or shooting.${converted(g) ? ' ' + convNote(g) + '.' : ''}</p></section>`;
  } else if (g.raw.history_only) {
    flow = `<section class="card" style="margin-top:20px"><h2>Final score only</h2><p class="mut" style="margin:6px 0 0">Nobody's points were logged for this one. It's here for the history and doesn't count toward anyone's record, rating or stats.</p></section>`;
  } else {
    flow = `<section class="card" style="margin-top:20px"><h2>No shot log for this one</h2><p class="mut" style="margin:6px 0 0">This game was logged from a stats screenshot, so there's no play-by-play: just final points and FG %.</p></section>`;
  }
  const box = g.box || {}, sum = (k) => g.teams.map((t) => total(t, box, k));
  const [made, shots, made1, made2, made3] = (makesOnly ? ['', '', '', 'made_2', 'made_3'] : ['fgm', 'fga', 'one_made', 'two_made', '']).map(sum);
  const pts = g.teams.map((t) => t.map((n) => (box[n] || {}).points).filter(Number.isFinite));
  const bars = compare([
    ['Baskets', ...(makesOnly ? [0, 1].map((i) => made2[i] + made3[i]) : made)], ['Shots taken', ...shots],
    ['Shooting %', ...[0, 1].map((i) => Math.round(100 * made[i] / shots[i])), (v) => v + '%'], ['1s made', ...made1], ['2s made', ...made2], ['3s made', ...made3],
    ["Top scorer's points", ...pts.map((p) => (p.length ? Math.max(...p) : NaN))], ['Biggest lead', ...lead], ['Best run', ...run, (v) => (v ? v + '–0' : 'None')]]);
  const frac = (m, a) => (Number.isFinite(a) ? `${m}/${a}` : '—'), pctOf = (m, a) => (a ? Math.round(100 * m / a) + '%' : '—');
  const line = (n) => {
    const b = box[n] || {};
    if (makesOnly) return [plink(n), b.points, b.made_2, b.made_3];
    return [plink(n), b.points, frac(b.fgm, b.fga), Number.isFinite(b.fga) ? pctOf(b.fgm, b.fga) : b.fg_percent_displayed != null ? b.fg_percent_displayed + '%' : '—', frac(b.one_made, b.one_attempted), frac(b.two_made, b.two_attempted)];
  };
  const tried = [sum('one_attempted'), sum('two_attempted')];
  const team = (i) => ['Team', g.score[i], ...(makesOnly ? [made2[i], made3[i]] : [frac(made[i], shots[i]), pctOf(made[i], shots[i]), frac(made1[i], tried[0][i]), frac(made2[i], tried[1][i])])];
  const byPts = (t) => t.slice().sort((a, b) => ((box[b] || {}).points || 0) - ((box[a] || {}).points || 0));
  const scorers = g.box ? boxScore({ sides: names, cols: makesOnly ? ['Pts', '2s made', '3s made'] : ['Pts', 'FG', 'FG%', '1s', '2s'], rows: g.teams.map((t) => byPts(t).map(line)), foot: [team(0), team(1)],
    intro: makesOnly ? `Misses weren't tracked, so this game is left out of FG % and shot stats.${converted(g) ? ' ' + convNote(g) + '.' : ''}` : shots.every(Number.isFinite) ? 'FG is shots made out of shots taken. The last two columns split that into 1s and 2s.' : 'Points and shooting percentage.' }) : '';
  return `<section class="fade">${head}${recordBadges(g, true)}${recordNote(g)}${bars}${scorers}${flow}${sameNight(g)}</section>`;
}
/* ---------- One Rocket League game ---------- */
function viewRLGame(g) {
  const names = ['Blue', 'Orange'], w = g.winner - 1, box = g.box || {};
  const deep = Object.values(box).some((b) => typeof b.boost_avg === 'number');
  const mvp = Object.entries(box).find(([, b]) => b.mvp);
  const len = g.raw.clock_s || g.raw.duration_s, mins = len ? `${Math.floor(len / 60)}:${String(len % 60).padStart(2, '0')}` : '';
  const ot = g.raw.overtime_s, by = g.score[w] - g.score[1 - w];
  const head = `<a class="back" href="#matches">← All matches</a>` + scoreboard({
    title: `${names[w]} wins ${g.score[w]}–${g.score[1 - w]}`, bar: `Rocket League · ${S.fmtDate(g.date)} · game ${g.num}${g.raw.title ? `<br>“${esc(g.raw.title)}”` : ''}`,
    sides: [0, 1].map((i) => ({ name: names[i], under: roster(g.teams[i]), score: g.score[i], won: i === w ? 'Winner' : '' })),
    foot: dots([g.raw.overtime ? 'Final in overtime' : 'Final', `Won by ${by}`, `${g.teams[0].length}v${g.teams[1].length}`, mins && `${mins} long`, ot && `${Math.floor(ot / 60)}:${String(ot % 60).padStart(2, '0')} of overtime`, g.raw.map && esc(g.raw.map)]),
  });
  const lead = (k) => { const r = Object.entries(box).sort((x, y) => (y[1][k] || 0) - (x[1][k] || 0)); return r[0] && r[0][1][k] && !(r[1] && r[1][1][k] === r[0][1][k]) ? r[0] : null; };
  const awards = [
    mvp && ['MVP', mvp[0], `${mvp[1].score} pts`],
    lead('goals') && ['Most goals', lead('goals')[0], `${lead('goals')[1].goals} goals`],
    lead('saves') && ['Most saves', lead('saves')[0], `${lead('saves')[1].saves} saves`],
    lead('demos') && ['Most demos', lead('demos')[0], `${lead('demos')[1].demos} demos`],
  ].filter(Boolean);
  const tiles = awards.length ? `<section class="card leaders" style="margin-top:20px"><h2>Game leaders</h2><div class="lead-grid">${awards.map(([l, n, v]) => `<div class="lead"><span class="lab">${l}</span><span class="who">${plink(n)}</span><span class="val">${v}</span></div>`).join('')}</div></section>` : '';
  const sum = (k) => g.teams.map((t) => total(t, box, k));
  const avg = (k) => sum(k).map((v, i) => Math.round(v / g.teams[i].length));
  const bars = compare([['Goals', ...g.score], ['Shots', ...sum('shots')], ['Saves', ...sum('saves')], ['Assists', ...sum('assists')], ['Demos', ...sum('demos')], ['Average boost held', ...avg('boost_avg')]]);
  const byScore = (t) => t.slice().sort((a, b) => ((box[b] || {}).score || 0) - ((box[a] || {}).score || 0));
  const mvpChip = ' <span class="chip" style="background:var(--gold);color:#1B1D22;padding:3px 8px;font-size:11px">MVP</span>';
  const stats = ['score', 'goals', 'assists', 'saves', 'shots', ...(deep ? ['demos', 'boost_avg'] : [])];
  const player = (n) => { const b = box[n] || {}; return [`${plink(n)}${b.mvp ? mvpChip : ''}<div class="mut" style="font-size:12px;font-weight:400">${esc(b.gamertag || '')}</div>`, ...stats.map((k) => b[k])]; };
  const team = (i) => ['Team', ...stats.map((k) => { const v = k === 'goals' ? g.score[i] : k === 'boost_avg' ? avg(k)[i] : sum(k)[i]; return Number.isFinite(v) ? v : '—'; })];
  const table = g.box ? boxScore({ sides: names, cols: ['Score', 'G', 'A', 'Sv', 'Sh', ...(deep ? ['Demos', 'Boost'] : [])], rows: g.teams.map((t) => byScore(t).map(player)), foot: [team(0), team(1)],
    intro: `G goals · A assists · Sv saves · Sh shots${deep ? ' · Boost is the average held' : ''}`, wide: deep && 'Swipe for demos and boost →' }) : '';
  const link = g.raw.ballchasing_id ? `<a class="card" href="${esc(g.raw.link)}" target="_blank" rel="noopener" style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:20px;text-decoration:none;font-weight:700;font-size:18px">Watch the 3D replay and full stats on ballchasing.com<span aria-hidden="true">↗</span></a>` : '';
  return `<section class="fade">${head}${recordBadges(g, true)}${bars}${table}${tiles}${link}
    ${g.raw.note ? `<p class="mut" style="font-size:14px;margin-top:16px">${teamSwitch(g) ? 'Someone switched teams during this one. The score and teams come from the replay file, so ballchasing.com may show it differently.' : esc(g.raw.note)}</p>` : ''}
    ${sameNight(g)}</section>`;
}

let flowObs = null;
function drawFlow(a, run, names, makesOnly) {
  const svg = document.getElementById('flow');
  if (!svg) return;
  const made = a.ev.map((e, k) => (e.made ? k : -1)).filter((k) => k >= 0);
  const tip = document.getElementById('flowtip');
  let geo = null, cur = -1;
  const show = (j) => {  // j = index into made[]
    if (!geo || j < 0 || j >= made.length) return;
    cur = j;
    const k = made[j], e = a.ev[k], s = e.score_after, before = k ? a.ev[k - 1].score_after : [0, 0];
    const t = e.team - 1, lead = s[0] - s[1], was = before[0] - before[1];
    const px = geo.x(k + 1), py = geo.y(a.pts[k + 1].m);
    const g = svg.querySelector('#fhov'); g.style.display = '';
    svg.querySelector('#fhl').setAttribute('x1', px); svg.querySelector('#fhl').setAttribute('x2', px);
    const c = svg.querySelector('#fhc'); c.setAttribute('cx', px); c.setAttribute('cy', py); c.setAttribute('fill', t ? '#E08A12' : '#2456E0');
    let note = lead === 0 ? 'Tied it up' : (Math.sign(lead) !== Math.sign(was) ? `${names[lead > 0 ? 0 : 1]} takes the lead` : `${names[lead > 0 ? 0 : 1]} up ${Math.abs(lead)}`);
    const val = e.value === 1 ? 'a 1' : `a ${e.value}`;
    tip.innerHTML = `<div class="ft-who"><i class="sw" style="background:${t ? 'var(--orange)' : 'var(--blue)'}"></i><b>${esc(e.player)}</b> scored ${val}</div>
      <div class="ft-score"><span style="color:#8FB0FF">${esc(names[0])} ${s[0]}</span> – <span style="color:#F2A33A">${s[1]} ${esc(names[1])}</span></div>
      <div class="ft-note">${note} · basket ${j + 1} of ${made.length}${makesOnly ? '' : ` · shot ${k + 1}`}</div>`;
    tip.hidden = false;
    const wrapW = svg.clientWidth, tw = tip.offsetWidth;
    tip.style.left = Math.max(0, Math.min(wrapW - tw, px - tw / 2)) + 'px';
    tip.style.top = Math.max(0, py - tip.offsetHeight - 14) + 'px';
    if (py - tip.offsetHeight - 14 < 0) tip.style.top = (py + 14) + 'px';
  };
  const hide = () => { cur = -1; tip.hidden = true; const g = svg.querySelector('#fhov'); if (g) g.style.display = 'none'; };
  const pick = (ev) => {
    if (!geo || !made.length) return;
    const r = svg.getBoundingClientRect(), px = ev.clientX - r.left;
    let best = 0, bd = Infinity;
    made.forEach((k, j) => { const d = Math.abs(geo.x(k + 1) - px); if (d < bd) { bd = d; best = j; } });
    show(best);
  };
  svg.onpointermove = pick; svg.onpointerdown = pick;
  svg.onpointerleave = (ev) => { if (ev.pointerType === 'mouse') hide(); };
  svg.onkeydown = (ev) => {
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') { ev.preventDefault(); show(cur < 0 ? 0 : Math.max(0, Math.min(made.length - 1, cur + (ev.key === 'ArrowRight' ? 1 : -1)))); }
    if (ev.key === 'Escape') hide();
  };
  svg.onblur = hide;
  const draw = () => {
    const W = svg.clientWidth || 600, H = 300, padL = 40, padR = 12, padT = 32, padB = 30;
    const maxM = Math.max(3, ...a.pts.map((p) => Math.abs(p.m)));
    const n = a.pts.length - 1 || 1;
    const x = (i) => padL + (W - padL - padR) * i / n;
    const y = (m) => padT + (H - padT - padB) * (maxM - m) / (2 * maxM);
    geo = { x, y };
    let d = `M${x(0)},${y(0)}`;
    a.pts.slice(1).forEach((p) => { d += `H${x(p.i).toFixed(1)}V${y(p.m).toFixed(1)}`; });
    const area = `${d}H${x(n)}V${y(0)}H${x(0)}Z`;
    const z = y(0);
    const ticks = [];
    const step = maxM > 6 ? 4 : 2;
    for (let m = -step * Math.floor(maxM / step); m <= maxM; m += step) ticks.push(m); // always lands on 0
    const band = run ? `<rect x="${x(run.start - 1)}" y="${padT}" width="${Math.max(2, x(run.end) - x(run.start - 1))}" height="${H - padT - padB}" fill="currentColor" opacity=".07"></rect>
      <text x="${x(run.start - 1) > W - 130 ? x(run.end) - 4 : x(run.start - 1) + 4}" text-anchor="${x(run.start - 1) > W - 130 ? 'end' : 'start'}" y="${padT - 12}" font-size="12" fill="currentColor" opacity=".7">${esc(names[run.team])} ${run.pts}–0 run</text>` : '';
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = `<defs><clipPath id="up"><rect x="0" y="0" width="${W}" height="${z}"></rect></clipPath><clipPath id="dn"><rect x="0" y="${z}" width="${W}" height="${H}"></rect></clipPath></defs>
      ${band}
      ${ticks.map((m) => `<line x1="${padL}" x2="${W - padR}" y1="${y(m)}" y2="${y(m)}" stroke="currentColor" opacity="${m === 0 ? .5 : .1}"></line><text x="${padL - 8}" y="${y(m) + 4}" text-anchor="end" font-size="12" fill="currentColor" opacity=".6">${m === 0 ? '0' : '+' + Math.abs(m)}</text>`).join('')}
      <path d="${area}" fill="#2456E0" opacity=".25" clip-path="url(#up)"></path><path d="${area}" fill="#F2A33A" opacity=".35" clip-path="url(#dn)"></path>
      <path d="${d}" fill="none" stroke="#2456E0" stroke-width="2.5" clip-path="url(#up)"></path><path d="${d}" fill="none" stroke="#E08A12" stroke-width="2.5" clip-path="url(#dn)"></path>
      ${made.map((k) => `<circle cx="${x(k + 1).toFixed(1)}" cy="${y(a.pts[k + 1].m).toFixed(1)}" r="2.6" fill="${a.ev[k].team === 1 ? '#2456E0' : '#E08A12'}" opacity=".85"></circle>`).join('')}
      <g id="fhov" style="display:none"><line id="fhl" y1="${padT}" y2="${H - padB}" stroke="currentColor" opacity=".35" stroke-dasharray="3 3"></line><circle id="fhc" r="6" stroke="var(--card)" stroke-width="2.5"></circle></g>
      <text x="${padL}" y="${H - 8}" font-size="12" fill="currentColor" opacity=".6">${makesOnly ? 'Basket' : 'Shot'} 1</text><text x="${W - padR}" y="${H - 8}" text-anchor="end" font-size="12" fill="currentColor" opacity=".6">${makesOnly ? 'Basket' : 'Shot'} ${n}</text>`;
  };
  if (flowObs) flowObs.disconnect();
  flowObs = new ResizeObserver(() => { const keep = cur; draw(); if (keep >= 0) show(keep); else hide(); });
  flowObs.observe(svg);
}

function notFound() { return `<section class="card empty"><h2>Nothing here</h2><p><a href="#leaderboards">Back to the standings</a></p></section>`; }

/* ---------- Router ---------- */
function route() {
  if (!D) return; // a tab tapped while the games are still loading opens once they arrive
  const h = location.hash.replace(/^#/, '') || 'leaderboards';
  let html, nav = h;
  if (h === 'leaderboards' || h.startsWith('leaderboards/')) { html = viewBoards(h.slice(13)); nav = 'leaderboards'; }
  else if (h === 'matches') html = viewMatches();
  else if (h === 'players') html = viewPlayers();
  else if (h === 'rivals' || h.startsWith('rivals/')) { html = viewRivals(h.slice(7)); nav = 'rivals'; }
  else if (h === 'records' || h.startsWith('records/')) { html = viewRecords(h.slice(8)); nav = 'records'; }
  else if (h.startsWith('player-')) { html = viewPlayer(h.slice(7)); nav = 'players'; }
  else if (FV && /^fantasy-\d{4}(\/|$)/.test(h)) { html = FV.season(h); nav = 'leaderboards'; }
  else if (FV && h.startsWith('fantasy-')) { html = FV.game(h); nav = 'matches'; }
  else if (h.startsWith('game-')) { html = viewGame(h); nav = 'matches'; }
  else html = notFound();
  $view.innerHTML = html;
  const h1 = $view.querySelector('h1'), who = $view.querySelector('.sport-hero .kick');
  document.title = `${h.startsWith('leaderboards') || !h1 ? '' : `${who ? who.textContent + ' ' : ''}${h1.textContent.trim()} · `}skibidi.stats`;
  hints();
  document.querySelectorAll('[data-nav]').forEach((a) => { if (a.dataset.nav === nav) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
}
// the "Swipe the table" hint only shows when that table really runs past its box
const hints = () => $view.querySelectorAll('.swipe').forEach((h) => { const t = h.previousElementSibling; h.hidden = t.scrollWidth <= t.clientWidth + 1; });
addEventListener('resize', hints);
if (document.fonts) document.fonts.addEventListener('loadingdone', hints);
$view.addEventListener('click', (e) => {
  const t = e.target.closest('[data-stab]');
  if (t) { const [sid, k] = t.dataset.stab.split('|'); sessTab[sid] = k; route(); const again = document.querySelector(`[data-stab="${CSS.escape(t.dataset.stab)}"]`); if (again) again.focus({ preventScroll: true }); return; }
  const m = e.target.closest('[data-msort],[data-msport],[data-mseason],[data-mplayer],[data-mclear],[data-mall]');
  if (m) {
    const d = m.dataset;
    if (d.mall) { // focus moves to the first session it revealed, or the first game when the list is one long card
      const n = document.querySelectorAll('.session').length, k = document.querySelectorAll('.match').length;
      M.all = true; route();
      const next = document.querySelectorAll('.session')[n] || document.querySelectorAll('.match')[k], to = next && next.querySelector('button, .meta > a, a');
      if (to) to.focus({ preventScroll: true });
      return;
    }
    if (d.msort) { M.sort = d.msort; if (M.sport === 'fantasy') M.all = false; }
    if (d.msport) { M.sport = d.msport; M.all = false; if (d.msport === 'fantasy') M.players = M.players.filter((n) => D.fantasy.crew.includes(n)); }
    if (d.mseason) { M.season = d.mseason; M.all = false; }
    if (d.mplayer) M.players = M.players.includes(d.mplayer) ? M.players.filter((n) => n !== d.mplayer) : [...M.players, d.mplayer];
    if (d.mclear) { M.sort = 'new'; M.sport = 'all'; M.players = []; M.season = ''; }
    const key = Object.entries(d)[0];
    route();
    const again = document.querySelector(`[data-${key[0].replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="${CSS.escape(key[1])}"]`);
    if (again) again.focus({ preventScroll: true });
    return;
  }
  const rv = e.target.closest('a[data-rvnav]');
  if (rv && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    const label = rv.getAttribute('aria-label') ? null : rv.textContent;
    history.replaceState(null, '', rv.getAttribute('href')); route();
    const again = [...document.querySelectorAll('a[data-rvnav]')].find((x) => x.getAttribute('aria-current') === 'page' && x.textContent === label) || document.querySelector('.rv-swap');
    if (again && (label || rv.classList.contains('rv-swap'))) again.focus({ preventScroll: true });
    return;
  }
  const sc = e.target.closest('[data-sclose],[data-sall]');
  if (sc) {
    if (sc.dataset.sclose) { const id = sc.dataset.sclose; if (closed.has(id)) closed.delete(id); else closed.add(id); }
    else (sc.dataset.ids || '').split(',').filter(Boolean).forEach((id) => (sc.dataset.sall === 'shut' ? closed.add(id) : closed.delete(id)));
    saveClosed(); route();
    const again = sc.dataset.sclose ? document.querySelector(`[data-sclose="${CSS.escape(sc.dataset.sclose)}"]`) : document.querySelector('[data-sall]');
    if (again) again.focus({ preventScroll: true });
    return;
  }
  const gl = e.target.closest('[data-glog]');
  if (gl) {
    const lists = [...gl.parentElement.querySelectorAll('.lim')];
    lists.forEach((l) => l.classList.remove('lim')); gl.remove();
    const shownList = lists.find((l) => l.offsetParent), next = shownList && shownList.querySelectorAll('.gcard, th[scope=row] a')[FIRST_GAMES];
    if (next) next.focus({ preventScroll: true });
    return;
  }
  const rs = e.target.closest('[data-rsport]');
  if (rs) { recSport = rs.dataset.rsport; history.replaceState(null, '', '#records/' + recSport); route(); const again = document.querySelector(`[data-rsport="${recSport}"]`); if (again) again.focus({ preventScroll: true }); return; }
  const b = e.target.closest('[data-board]');
  if (!b) return;
  boardSport = b.dataset.board;
  try { localStorage.setItem('crew-board', boardSport); } catch (err) {}
  history.replaceState(null, '', '#leaderboards/' + boardSport); route();
  const again = document.querySelector(`[data-board="${boardSport}"]`);
  if (again) again.focus({ preventScroll: true });
});
// Back/Forward return to where you were; following a link starts at the top.
// The scroll position is saved into the history entry just before a link is followed.
document.addEventListener('click', (e) => {
  const l = e.target.closest && e.target.closest('a[href^="#"]');
  if (l && !e.defaultPrevented && !e.metaKey && !e.ctrlKey) history.replaceState({ y: scrollY }, '');
}, true);
addEventListener('hashchange', () => {
  const y = history.state && typeof history.state.y === 'number' ? history.state.y : 0;
  route();
  scrollTo(0, y);
});
$view.addEventListener('change', (e) => {
  if (e.target.matches('select[data-scope]')) { history.replaceState(null, '', e.target.value); route(); document.querySelector('select[data-scope]').focus(); return; }
  const s = e.target.closest('select[data-rv]');
  if (!s) return;
  const [, sa, sb, sp, md] = (location.hash.match(/^#rivals\/([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)/) || []);
  const cur = { a: document.querySelector('select[data-rv="a"]').value, b: document.querySelector('select[data-rv="b"]').value };
  history.replaceState(null, '', `#rivals/${cur.a}/${cur.b}/${sp || 'all'}/${md || 'vs'}`); route();
  const again = document.querySelector(`select[data-rv="${s.dataset.rv}"]`); if (again) again.focus();
});
// "Show all" and "+N more" go away once opened, so keyboard focus moves to the first game or name they revealed
$view.addEventListener('toggle', (e) => {
  if (!e.target.open || !e.target.matches('details.allg, details.rmore')) return;
  const first = e.target.querySelector('a');
  if (first) first.focus({ preventScroll: true });
}, true);
$view.addEventListener('toggle', (e) => { if (e.target.classList && e.target.classList.contains('mfilters')) M.open = e.target.open; }, true);

// Fantasy joins the other sports: see join() in fantasy.js for what it adds to
function addFantasy(log) {
  const F = window.Fantasy.build(log);
  window.Fantasy.join(D, I, F);
  FV = window.FantasyViews(F, { esc, plink, rec, pctTxt, signed, delta, rdiff, formDots, chip, gameList, recordBadges, scoreboard, compare, boxScore, ratingTable, rivHref, ratingCard, scoreTxt, notFound, hints, sessToggle, isShut: (id) => closed.has(id), S, FIRST_GAMES, FIRST_SESSIONS, switcher: sportSwitcher, player: (n) => D.players[n] });
}

const load = (f) => fetch(f, { cache: 'no-cache' }).then((r) => r.json());
Promise.all([load('games.json'), load('fantasy.json').catch(() => null)]).then(([log, fantasy]) => {
  D = S.build(log);
  I = window.Insights.build(D);
  if (fantasy) try { addFantasy(fantasy); } catch (e) { console.error(e); } // the rest of the site still works without it
  document.getElementById('updated').textContent = `Stats through ${S.fmtDate(D.last)}, ${D.last.slice(0, 4)}`;
  route();
}).catch(() => { $view.innerHTML = '<section class="card empty"><h2>Couldn\'t load the stats</h2><p>Try refreshing the page.</p></section>'; });
}

// phones: once a wide table is swiped, shade the pinned column's edge and drop the hint
document.addEventListener('scroll', (e) => {
  const t = e.target;
  if (!t.classList || !t.classList.contains('wide')) return;
  t.classList.toggle('moved', t.scrollLeft > 4);
  const hint = t.nextElementSibling;
  if (hint && hint.classList.contains('swipe') && t.scrollLeft > 4) hint.classList.add('gone');
}, true);
