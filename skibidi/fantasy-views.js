// Fantasy football pages. app.js hands over its helpers in `h` and calls these from its router:
//   board()    the Fantasy tab on Leaderboards       matches()  the Fantasy list on Matches
//   season()   #fantasy-2024 and #fantasy-2024/w5    game()     #fantasy-2024-w5-clay-jack
//   player()   #player-clay/fantasy and /fantasy/2024
(function (root) {
  root.FantasyViews = function (F, h) {
    const { esc, plink, rec, pctTxt, signed, delta, formDots, chip, S } = h;
    const FX = root.Fantasy;
    const list = (a) => a.filter(Boolean).join(' · ');
    const one = (n) => (n == null ? '—' : n.toFixed(1));
    const two = (n) => (n == null ? '–' : n.toFixed(2));
    const mgr = (n, linked = true) => (FX.isGuest(n) ? `<span class="guest">${esc(n)}</span>` : linked ? plink(n) : esc(n));
    const initials = (n) => (FX.isGuest(n) ? `<span class="av sm ghost" aria-hidden="true">${esc(/^unknown/i.test(n) ? '?' : n.slice(0, 2).toUpperCase())}</span>` : `<span class="av sm">${esc(h.player(n).initials)}</span>`);
    const seasonHref = (s, week) => `#${s.id}${week ? '/w' + week : ''}`;
    const teamIn = (s, n) => s.teams.find((t) => t.manager === n) || {};
    const ordinal = (n) => (n && Number.isFinite(n) ? n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th') : '—');
    const label = (g) => (g.stage ? `${esc(g.stage)} · week ${g.week}` : `Week ${g.week}`);
    const player3 = (p) => `${esc(p[0])}\u00a0${p[2]}`;
    const guestNote = 'Names in gray are league managers from outside the crew. They count in the ratings and matchups, but have no page and hold no records.';
    const newest = F.seasons[F.seasons.length - 1];
    const ratingCell = (n) => { const x = F.ratings.R[n]; return `<span class="rt"><b>${Math.round(x.now)}</b>${delta(x.lastSessionDelta, x.now)}</span>`; };

    /* ---------- weekly lineups: one file per season, fetched when a page needs it ---------- */
    const files = {}, ready = {};   // the request, then the parsed season
    const seasonFile = (year) => files[year] || (files[year] = fetch(`fantasy/${year}.json`, { cache: 'no-cache' })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((f) => (ready[year] = f)).catch((e) => { delete files[year]; throw e; }));
    // a placeholder now, the real thing once the file is here (unless the page has moved on). A season
    // that's already here is drawn straight away, so Back returns to the right spot.
    let slot = 0;
    const later = (year, html) => {
      if (ready[year]) return `<div class="fx-later">${html(ready[year])}</div>`;
      const id = `fx-${++slot}`;
      seasonFile(year).then(html, () => '<section class="card"><p class="mut" style="margin:0">Couldn\'t load the lineups. Try refreshing the page.</p></section>')
        .then((out) => { const el = document.getElementById(id); if (el) { el.innerHTML = out; el.removeAttribute('aria-busy'); h.hints(); } });
      return `<div id="${id}" class="fx-later" aria-busy="true"><section class="card"><p class="mut" style="margin:0">Loading lineups…</p></section></div>`;
    };

    /* ---------- one matchup in a list ---------- */
    function matchRow(g, withYear) {
      const w = g.winner, side = (i) => {
        const cls = w === i + 1 ? 'win' : w ? 'lose' : '', name = teamIn(g.session, g.teams[i][0]).team;
        return `<span class="t ${cls}">${mgr(g.teams[i][0])}${name ? ` <span class="fx-team">${esc(name)}</span>` : ''}</span><span class="s ${cls === 'lose' ? 'lose' : ''}">${two(g.score && g.score[i])}</span>`;
      };
      const best = g.best && g.best.slice().sort((a, b) => b[2] - a[2])[0];
      const tags = [withYear ? `${g.season} · ${label(g)}` : g.stage && esc(g.stage), !g.score && 'Score not recorded', g.estimated && 'Score estimated', best && `Best player: ${player3(best)}`];
      return `<div class="match">${side(0)}${side(1)}<div class="meta"><span>${list(tags)} ${h.recordBadges(g)}</span><a href="#${g.id}" aria-label="Details for ${esc(g.teams.flat().join(' vs '))}, week ${g.week}, ${g.season}">Details →</a></div></div>`;
    }

    /* ---------- Leaderboards tab ---------- */
    function board() {
      const podium = F.board.slice(0, 3).map((b, i) => `<a class="podium ${i ? '' : 'first'}" href="#player-${esc(h.player(b.name).slug)}/fantasy">
        <div class="top"><span class="av">${esc(h.player(b.name).initials)}</span><span class="place">${['1st', '2nd', '3rd'][i]}</span></div>
        <div style="margin-top:auto"><div class="big">${esc(b.name)}</div><div style="margin-top:6px;opacity:.85">${list([rec(b), `${b.ppg.toFixed(1)} pts a game`, b.titles && `${b.titles} title${b.titles > 1 ? 's' : ''}`])}</div></div></a>`).join('');
      const rows = F.board.map((b, i) => `<tr><td><b>${i + 1}</b></td><th scope="row" style="font-weight:400"><a class="pl" href="#player-${esc(h.player(b.name).slug)}/fantasy">${initials(b.name)}${esc(b.name)}</a></th>
        <td class="num rtc">${ratingCell(b.name)}</td><td class="num"><b>${rec(b)}</b></td><td class="num">${pctTxt(b)}</td><td class="num">${b.ppg.toFixed(1)}</td><td class="num">${b.titles || ''}</td><td class="num">${ordinal(b.finish)}</td><td class="hide-sm">${formDots(F.streaks[b.name].form)}</td></tr>`).join('');
      const power = newest.teams.slice().sort((a, b) => F.ratings.R[b.manager].now - F.ratings.R[a.manager].now).map((t, i) => {
        const guest = FX.isGuest(t.manager), name = `${initials(t.manager)}${esc(t.manager)}`;
        return `<tr${guest ? ' class="ghost-row"' : ''}><td><b>${i + 1}</b></td><th scope="row" style="font-weight:400">${guest ? `<span class="pl">${name}</span>` : `<a class="pl" href="#player-${esc(h.player(t.manager).slug)}/fantasy/${newest.season}">${name}</a>`}</th>
          <td class="num rtc">${ratingCell(t.manager)}</td><td class="num">${rec(t)}</td><td class="num">${t.ppg.toFixed(1)}</td></tr>`;
      }).join('');
      const champs = F.seasons.filter((s) => s.done).reverse().map((s) => `<div class="champ"><div class="big"><a href="${seasonHref(s)}">${esc(s.champion)}</a></div><div class="when">${s.season} · beat ${esc(s.runnerUp)}</div></div>`);
      const latest = newest.games.filter((g) => g.winner).slice().reverse().map((g) => { const w = g.winner - 1; return `<a class="game" href="#${g.id}" style="text-decoration:none"><span class="who"><b>${esc(g.teams[w][0])}</b> <span class="mut">beat ${esc(g.teams[1 - w][0])}</span><span class="mut" style="display:block;font-size:13px">${label(g)}</span></span><span class="sc">${g.score ? `${two(g.score[w])}–${two(g.score[1 - w])}` : ''}</span></a>`; });
      const alive = newest.teams.filter((t) => t.alive).map((t) => mgr(t.manager));
      return `<div class="grid3 podiums">${podium}</div>
      <div class="row"><div class="main-col fx-stack"><section class="card"><h2>Fantasy standings</h2><p class="mut" style="margin:6px 0 8px;font-size:15px">All seasons since ${F.seasons[0].season}, ranked by regular season win %.</p>
        <div class="scroll wide ranked"><table><thead><tr><th scope="col" style="width:7%">#</th><th scope="col">Player</th><th scope="col" class="num" title="Starts at 1000 and moves after every matchup. The arrow is the change from their last one.">Rating</th><th scope="col" class="num">Record</th><th scope="col" class="num">Win %</th><th scope="col" class="num">PPG</th><th scope="col" class="num">Titles</th><th scope="col" class="num">Best finish</th><th scope="col" class="hide-sm">Form</th></tr></thead><tbody>${rows}</tbody></table></div><p class="swipe">Swipe the table for more →</p></section>
        <section class="card"><h2>${newest.season} power rankings</h2><p class="mut" style="margin:6px 0 8px;font-size:15px">Everyone in the league this year, by rating${newest.done ? '' : ` through week ${newest.lastWeek}`}.${alive.length ? ` Still alive: ${S.list(alive)}.` : ''}</p>
        <div class="scroll wide ranked"><table><thead><tr><th scope="col" style="width:7%">#</th><th scope="col">Manager</th><th scope="col" class="num">Rating</th><th scope="col" class="num">${newest.season}</th><th scope="col" class="num">PPG</th></tr></thead><tbody>${power}</tbody></table></div><p class="swipe">Swipe the table for more →</p>
        <p class="mut" style="margin:14px 0 0;font-size:14px">${guestNote}</p></section></div>
      <aside class="side-col"><section class="card"><h2>Seasons</h2><p class="mut" style="margin:6px 0 12px;font-size:15px">Standings, bracket and every week.</p><div class="fx-years">${F.seasons.slice().reverse().map((s) => `<a class="nchip" href="${seasonHref(s)}">${s.season}</a>`).join('')}</div></section>
        <section class="hero champs"><p class="kick mut" style="color:#A9ADA4">League champions</p>${h.gameList(champs, 6, 'champions')}</section>
        <section class="card"><h2>Latest matchups</h2>${h.gameList(latest, 5, 'matchups')}</section></aside></div>`;
    }

    /* ---------- one season ---------- */
    function bracket(s) {
      const box = (g) => { const side = (i) => { const n = g.teams[i][0]; return `<div class="bk-team ${g.winner === i + 1 ? 'win' : 'lose'}"><span class="bk-seed">${teamIn(s, n).seed || ''}</span><span class="bk-name">${mgr(n)}</span><span class="bk-sc">${two(g.score && g.score[i])}</span></div>`; };
        return `<div class="bk-match">${side(0)}${side(1)}</div>`; };
      const cols = [['First round', 'First round'], ['Semifinal', 'Semifinals'], ['Championship', 'Final']]
        .map(([k, l]) => [l, s.games.filter((g) => g.stage === k).map(box).join('')]).filter(([, b]) => b);
      if (!cols.length) return '';
      if (s.champion) cols.push(['Champion', `<div class="bk-champ"><span style="font-size:13px;color:#5A4A12">Won it all</span><b>${mgr(s.champion)}</b></div>`]);
      const alive = s.teams.filter((t) => t.alive).map((t) => mgr(t.manager));
      return `<section class="card" style="margin-top:20px"><h2>Playoffs</h2>${s.done ? (s.games.some((g) => g.stage === 'Championship' && !g.score) ? '<p class="mut" style="margin:6px 0 0;font-size:15px">The final week\'s winners are known, but its scores were never recovered.</p>' : '') : `<p class="mut" style="margin:6px 0 0;font-size:15px">Still going.${alive.length ? ` Left in it: ${S.list(alive)}.` : ''}</p>`}
        <div class="scroll"><div class="bracket" style="grid-template-columns:repeat(${cols.length},minmax(200px,1fr))">${cols.map(([l, b]) => `<div class="bk-col"><h3>${l}</h3><div class="bk-body">${b}</div></div>`).join('')}</div></div></section>`;
    }
    function season(path) {
      const [, year, wk] = /^fantasy-(\d{4})(?:\/w(\d+))?$/.exec(path) || [];
      const s = F.seasons.find((x) => x.season === +year);
      if (!s) return h.notFound();
      const week = s.weeks.includes(+wk) ? +wk : s.lastWeek;
      const sides = s.games.filter((g) => g.score).flatMap((g) => [0, 1].map((i) => ({ g, i, n: g.teams[i][0], v: g.score[i], won: g.winner === i + 1 })));
      const most = (a, f) => a.reduce((x, y) => (x && f(x) >= f(y) ? x : y), null);
      const hi = most(sides, (x) => x.v), lo = most(sides, (x) => -x.v), beat = most(sides.filter((x) => !x.won), (x) => x.v);
      const close = most(s.games.filter((g) => g.score), (g) => -FX.margin(g)), blow = most(s.games.filter((g) => g.score), FX.margin);
      const star = most(sides.filter((x) => x.g.best), (x) => x.g.best[x.i][2]);
      const lucky = most(s.teams, (t) => t.luck), robbed = most(s.teams, (t) => -t.luck);
      const card = (l, v, who, g, extra) => `<div class="rec"><span class="rlab">${l}</span><b class="rval">${v}</b><div class="rholders"><span class="rwho">${who}</span>${g ? `<a class="rwhen" href="#${g.id}">${label(g)}</a>` : `<span class="rwhen">${extra}</span>`}</div></div>`;
      const pair = (g) => `${mgr(g.teams[g.winner - 1][0])} <span class="mut" style="font-weight:400">over</span> ${mgr(g.teams[2 - g.winner][0])}`;
      const recs = [card('Highest score', two(hi.v), mgr(hi.n), hi.g), card('Lowest score', two(lo.v), mgr(lo.n), lo.g),
        card('Biggest blowout', `By ${two(FX.margin(blow))}`, pair(blow), blow), card('Closest matchup', `By ${two(FX.margin(close))}`, pair(close), close),
        card('Toughest loss', two(beat.v), mgr(beat.n), beat.g), star && card('Best player game', star.g.best[star.i][2], `${esc(star.g.best[star.i][0])} <span class="mut" style="font-weight:400">for</span> ${mgr(star.n)}`, star.g),
        card('Luckiest', `${signed(+lucky.luck.toFixed(1))} wins`, mgr(lucky.manager), null, `${rec(lucky)}, expected ${one(lucky.expected)} wins`), card('Unluckiest', `${signed(+robbed.luck.toFixed(1))} wins`, mgr(robbed.manager), null, `${rec(robbed)}, expected ${one(robbed.expected)} wins`)].filter(Boolean).join('');
      const rows = s.teams.map((t, i) => `<tr${FX.isGuest(t.manager) ? ' class="ghost-row"' : ''}><td><b>${t.finish || i + 1}</b></td><th scope="row" style="font-weight:600">${FX.isGuest(t.manager) ? mgr(t.manager) : `<a href="#player-${esc(h.player(t.manager).slug)}/fantasy/${s.season}">${esc(t.manager)}</a>`}${t.team ? `<div class="fx-team">${esc(t.team)}</div>` : ''}</th>
        <td class="num"><b>${rec(t)}</b></td><td class="num">${one(t.ppg)}</td><td class="num">${two(t.points_for)}</td><td class="num">${two(t.points_against)}</td><td class="num">${signed(+t.luck.toFixed(1))}</td><td class="num">${t.seed || '—'}</td></tr>`).join('');
      const pills = `<div class="pills tabs" role="group" aria-label="Season">${F.seasons.slice().reverse().map((x) => `<a class="pill fx-pill" href="${seasonHref(x)}"${x === s ? ' aria-current="page"' : ''}>${x.season}</a>`).join('')}</div>`;
      const games = s.games.filter((g) => g.week === week);
      const headline = s.champion ? `${mgr(s.champion)} won the title${s.runnerUp ? `, beating ${mgr(s.runnerUp)} in the final` : ''}.` : `In progress, through week ${s.lastWeek}.`;
      return `<section class="fade"><a class="back" href="#leaderboards/fantasy">← Fantasy</a>
        <div class="hero sport-hero c-fantasy"><div><p class="kick" style="color:inherit;opacity:.8;font-weight:700">Fantasy season</p><h1 style="font-size:clamp(44px,7vw,84px)">${s.season}</h1><p style="margin:10px 0 0;opacity:.9">${headline} ${s.teams.length} teams.</p></div></div>
        <div style="margin-top:20px">${pills}</div>
        <section class="card" style="margin-top:20px"><h2>${s.done ? 'Final standings' : 'Standings'}</h2><p class="mut" style="margin:6px 0 8px;font-size:15px">${s.done ? 'Ordered by final place, after the playoffs.' : 'Ordered by seed.'} Luck is wins above or below what those scores would usually earn.</p>
          <div class="scroll wide ranked"><table><thead><tr><th scope="col" style="width:7%">#</th><th scope="col">Manager</th><th scope="col" class="num">Record</th><th scope="col" class="num">PPG</th><th scope="col" class="num">Points</th><th scope="col" class="num">Against</th><th scope="col" class="num">Luck</th><th scope="col" class="num">Seed</th></tr></thead><tbody>${rows}</tbody></table></div><p class="swipe">Swipe the table for points, luck and seed →</p></section>
        ${bracket(s)}
        <section class="card" style="margin-top:20px"><div class="session-head"><h2>Week ${week}</h2><label class="rv-sel scope fx-week"><span class="mlab">Week</span><select data-scope>${s.weeks.map((w) => `<option value="${seasonHref(s, w)}"${w === week ? ' selected' : ''}>Week ${w}${s.games.find((g) => g.week === w).post ? ' · playoffs' : ''}</option>`).join('')}</select></label></div>${games.map((g) => matchRow(g)).join('')}</section>
        <section class="card" style="margin-top:20px"><h2>Best and worst of ${s.season}</h2><p class="mut" style="margin:6px 0 4px;font-size:15px">Across the whole league.</p><div class="recs">${recs}</div></section></section>`;
    }

    /* ---------- one matchup ---------- */
    const SLOTS = ['QB', 'WR', 'RB', 'TE', 'FLEX', 'K', 'DEF'];
    // points by position, then both lineups with their benches
    function lineups(g, order, f) {
      const all = order.map((n) => f.weeks[g.week][n]), pts = (p) => p[4] || 0, sum = (rows) => rows.reduce((x, p) => x + pts(p), 0);
      const at = (rows, k) => rows.filter((p) => p[3] === k).sort((a, b) => pts(b) - pts(a));
      const slots = [...new Set([...SLOTS, ...all.flat().map((p) => p[3])])].filter((k) => k !== 'BN' && all.some((r) => at(r, k).length));
      const line = (p) => [`${esc(p[0])}<div class="mut" style="font-size:13px;font-weight:400">${list([p[3] !== 'BN' && esc(p[3]), p[1] !== p[3] && esc(p[1]), p[2] && esc(p[2])])}</div>`, p[4] == null ? '—' : two(p[4]), p[5] ? two(p[5]) : '—'];
      const starters = all.map((r) => slots.flatMap((k) => at(r, k))), bench = all.map((r) => at(r, 'BN'));
      const row = (p) => { const [n, a, b] = line(p); return `<tr><th scope="row">${n}</th><td class="num"><b>${a}</b></td><td class="num">${b}</td></tr>`; };
      return h.compare(slots.map((k) => [esc(k), ...all.map((r) => sum(at(r, k))), two]), 'Points by position')
        + h.boxScore({ title: 'Lineups', sides: order.map(mgr), cols: ['Pts', 'Proj'], rows: starters.map((r) => r.map(line)), foot: starters.map((r) => ['Team', two(sum(r)), two(r.reduce((x, p) => x + (p[5] || 0), 0))]),
          after: bench.map((b) => (b.length ? `<details class="fold"><summary>Bench · ${two(sum(b))} points</summary><table><thead><tr><th scope="col">Player</th><th scope="col" class="num">Pts</th><th scope="col" class="num">Proj</th></tr></thead><tbody>${b.map(row).join('')}</tbody></table></details>` : '')) });
    }
    function game(id) {
      const g = F.games.find((x) => x.id === id);
      if (!g) return h.notFound();
      const w = g.winner - 1, l = 1 - w, s = g.session, names = g.teams.map((t) => t[0]), cols = ['var(--blue)', 'var(--orange)'];
      const win = g.winner ? names[w] : names[0], lose = g.winner ? names[l] : names[1];
      const m = FX.margin(g), sub = list(['Final', m != null && `Won by ${two(m)}`, g.projected && `<span class="nw">projected ${two(g.projected[w])}–${two(g.projected[l])}</span>`, g.projected && g.projected[w] < g.projected[l] && 'an upset', !g.score && 'The score was never recovered', g.estimated && 'score worked out from season totals']);
      // one side of the scoreboard. The record is the regular season so far, the way a broadcast shows it
      const side = (i) => {
        const n = names[i], t = teamIn(s, n), won = i === w, so = F.results[n].filter((r) => r.g.session === s && !r.g.post && r.g.week <= g.week), wins = so.filter((r) => r.won).length;
        return { name: mgr(n), under: `${t.team ? esc(t.team) + '<br>' : ''}${list([g.post && t.seed && `#${t.seed} seed`, `${wins}–${so.length - wins}`])}`, score: g.score ? two(g.score[i]) : won ? 'W' : 'L',
          won: !won ? '' : g.stage === 'Championship' ? 'Champion' : 'Winner' };
      };
      const hist = (n) => F.ratings.R[n].history.find((x) => x.g === g);
      const order = [win, lose];
      const going = (n) => Math.round(hist(n).rating - hist(n).delta), seen = (n) => F.results[n].filter((r) => r.g.session === s && r.g.week < g.week && r.mine != null);
      const ppg = (n) => { const r = seen(n); return r.length ? r.reduce((x, y) => x + y.mine, 0) / r.length : NaN; };
      const ratings = order.every(hist) ? h.ratingTable('How this matchup moved both fantasy ratings.', 'Manager', order.map((n, i) => [i, mgr(n), hist(n).rating, hist(n).delta])) : '';
      const before = h.compare([g.projected && ['Projected', ...(g.winner ? [w, l] : [0, 1]).map((i) => g.projected[i]), two], ['Points per game before this', ...order.map(ppg), one], order.every(hist) && ['Rating going in', ...order.map(going)]]);
      const met = F.games.filter((x) => x.winner && names.every((n) => x.teams.some((t) => t[0] === n)));
      const wins = met.filter((x) => x.teams[x.winner - 1][0] === win).length, crew = names.every((n) => !FX.isGuest(n));
      const series = met.length < 2 ? 'The only time these two have met.' : wins * 2 === met.length ? `The series is tied ${wins}–${wins}.` : `${mgr(wins * 2 > met.length ? win : lose)} leads the series ${Math.max(wins, met.length - wins)}–${Math.min(wins, met.length - wins)}.`;
      const extra = g.best ? [w, l].map((i) => `<p style="margin:12px 0 0"><i class="sw" style="background:${cols[i === w ? 0 : 1]}"></i><b>${mgr(names[i])}</b><br><span class="mut">Best: ${player3(g.best[i])} · ${two(g.left[i])} left on the bench</span></p>`).join('') : '';
      const flipped = g.left && g.score && g.score[l] + g.left[l] > g.score[w] ? `<p class="mut" style="margin:12px 0 0">${mgr(lose)} would have won with their best lineup.</p>` : '';
      const week = s.games.filter((x) => x.week === g.week);
      return `<section class="fade"><a class="back" href="${seasonHref(s, g.week)}">← ${s.season}, week ${g.week}</a>
        ${h.scoreboard({ title: `${esc(win)} ${g.score ? `${two(g.score[w])},` : 'beat'} ${esc(lose)}${g.score ? ` ${two(g.score[l])}` : ''}`, bar: `Fantasy · ${s.season} · ${label(g)}`, sides: (g.winner ? [w, l] : [0, 1]).map(side), foot: sub })}${h.recordBadges(g, true)}
        ${g.best ? later(s.season, (f) => lineups(g, order, f)) : `${before}<section class="card"><h2>No lineups for this one</h2><p class="mut" style="margin:6px 0 0">${s.lineups ? "This week's lineups were never recovered." : `The ${s.season} lineups haven't been exported yet, just the scores.`}</p></section>`}
        ${ratings}<section class="card"><h2>Context</h2>${extra}${flipped}<p class="mut" style="margin:12px 0 0">${series}</p>${crew ? `<p style="margin:8px 0 0"><a href="${h.rivHref(win, lose, 'fantasy')}" style="font-weight:700">See the rivalry →</a></p>` : ''}</section>
        <nav class="night" aria-label="Other matchups that week"><h2>Same week</h2><div>${week.map((x) => { const n = x.teams.map((y) => y[0]), t = esc(x.winner ? `${n[x.winner - 1]} beat ${n[2 - x.winner]}` : n.join(' vs ')); return x === g ? `<span class="nchip on" aria-current="page">${t}</span>` : `<a class="nchip" href="#${x.id}">${t}</a>`; }).join('')}</div></nav></section>`;
    }

    /* ---------- one manager: career, or one season ---------- */
    const starTable = (rows) => `<table class="fx-stars" style="margin-top:8px"><thead><tr><th scope="col">Player</th><th scope="col" class="num">Starts</th><th scope="col" class="num">Points</th><th scope="col" class="num">Per start</th></tr></thead><tbody>${rows.map(([n, pos, c, p]) => `<tr><th scope="row" style="font-weight:600">${esc(n)} <span class="mut" style="font-weight:400;font-size:13px">${esc(pos)}</span></th><td class="num">${c}</td><td class="num"><b>${p.toFixed(1)}</b></td><td class="num">${(p / c).toFixed(1)}</td></tr>`).join('')}</tbody></table>`;
    function source(a) {
      const parts = [['draft', 'Drafted', 'var(--blue)'], ['pickup', 'Picked up', 'var(--orange)'], ['trade', 'Traded for', 'var(--gold)']].map(([k, l, c]) => [l, c, a.from[k] || 0]).filter((x) => x[2] > 0);
      const all = parts.reduce((x, p) => x + p[2], 0);
      if (!all) return '';
      const share = parts.map((p) => Math.round(100 * p[2] / all));
      return `<section class="card"><h2>Where the points came from</h2><p class="mut" style="margin:6px 0 14px;font-size:15px">Points from starters, by how they joined the team.</p>
        <div class="fx-src" role="img" aria-label="${parts.map((p, i) => `${p[0]} ${share[i]}%`).join(', ')}">${parts.map((p) => `<i style="flex:${p[2].toFixed(0)};background:${p[1]}"></i>`).join('')}</div>
        <div class="legend" style="margin-top:12px">${parts.map((p, i) => `<span><i class="sw" style="background:${p[1]}"></i>${p[0]} <b>${share[i]}%</b></span>`).join('')}</div></section>`;
    }
    function player(p, scope) {
      const career = F.totals(p.name), years = career.seasons.map((x) => x.s), cur = years.find((s) => String(s.season) === scope);
      if (scope && !cur) return h.notFound();
      const a = cur ? F.totals(p.name, cur) : career, t = cur && teamIn(cur, p.name);
      const shown = F.results[p.name].filter((r) => !cur || r.g.session === cur).slice().reverse();
      const href = (s) => `#player-${esc(p.slug)}/fantasy${s ? '/' + s.season : ''}`;
      const scopes = [null, ...years.slice().reverse()].map((s) => [href(s), s ? s.season : 'Career', s === (cur || null)]);
      const scopeBar = scopes.length > 6 ? `<label class="rv-sel scope"><span class="mlab">Show stats for</span><select data-scope>${scopes.map(([u, l, on]) => `<option value="${u}"${on ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`
        : `<div class="pills tabs" role="group" aria-label="Show stats for">${scopes.map(([u, l, on]) => `<a class="pill fx-pill" href="${u}"${on ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</div>`;
      const finish = cur ? (cur.done ? (t.finish ? ordinal(t.finish) : '—') : t.alive ? 'Alive' : 'Out') : a.titles || ordinal(a.finish);
      const tiles = [
        [rec(a), 'record', `${pctTxt(a)} win rate`],
        [one(a.ppg), 'points a game', `${Math.round(a.pf).toLocaleString('en-US')} total`],
        [a.pw + a.pl ? `${a.pw}–${a.pl}` : '—', 'postseason', 'playoffs and consolation'],
        cur ? [finish, cur.done ? 'final place' : 'in the playoffs', `of ${cur.teams.length} teams`] : [finish, a.titles ? `title${a.titles > 1 ? 's' : ''}` : 'best finish', a.titles ? `${a.finals} final${a.finals > 1 ? 's' : ''}` : `${a.finals || 'no'} final${a.finals === 1 ? '' : 's'}`],
        [two(a.high), 'highest score', `lowest ${two(a.low)}`],
        [signed(+a.luck.toFixed(1)), 'luck', `${one(a.expected)} expected wins`],
        ...(a.left == null ? [] : [[`${(100 * a.sharp).toFixed(1)}%`, 'lineup score', 'of the points they could have had'], [one(a.left), 'left on the bench', 'points a game']])
      ].map(([v, l, x]) => `<div class="tile"><b>${v}</b><span style="display:block;font-weight:700;color:var(--ink);margin-top:6px">${l}</span><span>${x}</span></div>`).join('');
      const bySeason = !cur && years.length > 1 ? `<section class="card" style="margin-top:20px"><h2>Season by season</h2><p class="mut" style="margin:6px 0 4px;font-size:15px">Tap a year to see just that season.</p>
        <div class="scroll wide"><table><thead><tr><th scope="col">Season</th><th scope="col" class="num">Record</th><th scope="col" class="num">PPG</th><th scope="col" class="num">Finish</th><th scope="col" class="num">Points</th><th scope="col" class="num">Against</th><th scope="col" class="num">Luck</th><th scope="col">Team</th></tr></thead><tbody>${a.seasons.slice().reverse().map(({ s, t: x }) => `<tr><th scope="row"><a href="${href(s)}" style="font-weight:700">${s.season}</a></th><td class="num"><b>${rec(x)}</b></td><td class="num">${one(x.ppg)}</td><td class="num">${s.done ? ordinal(x.finish) : 'in progress'}</td><td class="num">${two(x.points_for)}</td><td class="num">${two(x.points_against)}</td><td class="num">${signed(+x.luck.toFixed(1))}</td><td>${x.team ? esc(x.team) : '—'}</td></tr>`).join('')}</tbody></table></div><p class="swipe">Swipe the table for more →</p></section>` : '';
      const two2 = (left, right) => `<div class="row"><div class="main-col fx-stack">${left}</div>${right ? `<aside class="side-col">${right}</aside>` : ''}</div>`;
      let roster = '';
      if (cur && cur.lineups) roster = later(cur.season, (f) => {
        const by = {};
        Object.values(f.weeks).forEach((w) => (w[p.name] || []).forEach((x) => { if (x[3] === 'BN') return; const e = by[x[0] + x[1]] || (by[x[0] + x[1]] = [x[0], x[1], 0, 0]); e[2]++; e[3] += x[4] || 0; }));
        const all = Object.values(by).sort((x, y) => y[3] - x[3]), draft = f.draft[p.name] || [];
        const pos = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'].map((k) => [k, draft.filter((d) => d[1] === k).map((d) => esc(d[0]))]).filter((x) => x[1].length);
        return two2(`<section class="card"><h2>Best players</h2><p class="mut" style="margin:6px 0 0;font-size:15px">Points scored as a starter for ${esc(p.name)} in ${cur.season}.</p>${starTable(all.slice(0, 10))}</section>`,
          `${source(a)}${pos.length ? `<section class="card"><h2>The draft</h2><p class="mut" style="margin:6px 0 4px;font-size:15px">Who they drafted. Rounds weren't saved.</p>${pos.map(([k, ns]) => `<p style="margin:10px 0 0"><span class="rlab">${k}</span><br>${ns.join(', ')}</p>`).join('')}</section>` : ''}`);
      });
      else if (!cur && (F.stars[p.name] || []).length) roster = two2(`<section class="card"><h2>Best players</h2><p class="mut" style="margin:6px 0 0;font-size:15px">Most points scored as a starter for ${esc(p.name)}, all seasons with lineups.</p>${starTable(F.stars[p.name])}</section>`, source(a));
      const res = (r) => `<span class="wl ${r.won ? 'w' : 'l'}" style="display:inline-grid;width:26px;height:26px;font-size:12px;margin-right:6px">${r.won ? 'W' : 'L'}</span>${h.scoreTxt(r)}`;
      const title = (g) => `${cur ? '' : g.season + ' · '}${g.stage ? esc(g.stage) : `Week ${g.week}`}`;
      const lim = shown.length > h.FIRST_GAMES ? ' lim' : '', bestOf = (r) => (r.g.best ? player3(r.g.best[r.i]) : '—');
      const log = `<section class="card" style="margin-top:20px"><h2>Game by game</h2><p class="mut" style="margin:6px 0 4px;font-size:15px">${cur ? `${cur.season}` : 'Every matchup'}, newest first. Tap one for ${shown.some((r) => r.g.best) ? 'both lineups' : 'its page'}.</p>
        <div class="scroll wide glog${lim}"><table><thead><tr><th scope="col">Matchup</th><th scope="col" class="num">Result</th><th scope="col" class="num">Projected</th><th scope="col">Best player</th><th scope="col" class="num">Left on bench</th></tr></thead><tbody>${shown.map((r) => `<tr><th scope="row" style="font-weight:400"><a href="#${r.g.id}" style="font-weight:700">${title(r.g)}</a><div class="mut" style="font-size:12px">vs ${esc(r.opp[0])}</div></th><td class="num" style="white-space:nowrap">${res(r)}</td><td class="num">${r.g.projected ? two(r.g.projected[r.i]) : '—'}</td><td>${bestOf(r)}</td><td class="num">${r.g.left ? two(r.g.left[r.i]) : '—'}</td></tr>`).join('')}</tbody></table></div><p class="swipe">Swipe the table for more →</p>
        <div class="gcards${lim}">${shown.map((r) => `<a class="gcard" href="#${r.g.id}"><div class="gtop"><span style="font-weight:800">${title(r.g)}</span><span class="gres"><span class="wl ${r.won ? 'w' : 'l'}" style="display:inline-grid;width:24px;height:24px;font-size:11px">${r.won ? 'W' : 'L'}</span>${h.scoreTxt(r)}</span></div><div class="mut" style="font-size:13px">vs ${esc(r.opp[0])}${r.g.best ? ` · best: ${player3(r.g.best[r.i])}` : ''}</div></a>`).join('')}</div>
        ${lim ? `<button class="linkbtn showall" data-glog="1">Show all ${shown.length} games</button>` : ''}</section>`;
      const names = cur ? [t.team, ...(t.also || [])].filter(Boolean) : [];
      const line = cur ? list([names[0] && esc(names[0]), names.length > 1 && `also ${names.slice(1).map(esc).join(', ')}`, cur.champion === p.name && 'won the title']) || `${cur.season} season` : list([`${years.length} season${years.length > 1 ? 's' : ''}`, `${shown.length} matchups`, `#${p.sports.fantasy.rank} of ${p.sports.fantasy.of} on the leaderboard`]);
      return `<section class="fade"><a class="back" href="#player-${esc(p.slug)}">← ${esc(p.name)}</a>
        <div class="hero sport-hero c-fantasy"><div><p class="kick" style="color:inherit;opacity:.8;font-weight:700">${esc(p.name)}</p><h1 style="font-size:clamp(44px,7vw,84px)">Fantasy</h1><p style="margin:10px 0 0;opacity:.9">${line}</p></div>${h.switcher(p, 'fantasy')}</div>
        <div class="fx-scope">${scopeBar}${cur ? `<a href="${seasonHref(cur)}" class="fx-link">See the whole ${cur.season} season →</a>` : ''}</div>
        <div class="tiles sport-tiles" style="margin-top:16px">${tiles}</div>${h.ratingCard(p, 'fantasy', cur)}${bySeason}${roster}${log}</section>`;
    }

    /* ---------- the Fantasy list on Matches ---------- */
    // M is the page's sort and filter state; bar(total, extra) draws the shared filter card
    function matches(M, bar) {
      const year = M.season === 'all' ? null : F.seasons.find((s) => s.season === +M.season) || newest;
      const want = F.games.filter((g) => (!year || g.session === year) && M.players.every((n) => g.teams.some((t) => t[0] === n)));
      const byMargin = M.sort === 'close' || M.sort === 'blow';
      const shown = byMargin ? want.filter((g) => g.score && g.winner) : want, gone = want.length - shown.length;
      const top = (kick) => `<section class="fade"><p class="kick">${kick}</p><h1>Matches</h1>${bar(shown.length, gone ? ` · ${gone} left out (no score)` : '')}`;
      const span = year ? `the ${year.season} season` : `every season since ${F.seasons[0].season}`;
      if (!shown.length) return `${top(`Fantasy · ${span}`)}<section class="card"><p class="mut" style="margin:0">No matchups fit. Two people never share a team in fantasy, so pick at most two players.</p></section></section>`;
      const cap = M.all ? Infinity : byMargin ? 25 : h.FIRST_SESSIONS;
      const more = (n, what) => (n > cap ? `<button class="pill older" data-mall="1">Show ${n - cap} more ${what}${n - cap === 1 ? '' : 's'}</button>` : '');
      if (byMargin) {
        const sorted = shown.slice().sort((x, y) => (M.sort === 'close' ? 1 : -1) * (FX.margin(x) - FX.margin(y)) || y.order - x.order);
        return `${top(M.sort === 'close' ? 'Tightest finishes first' : 'Biggest margins first')}<section class="card session">${sorted.slice(0, cap).map((g) => `<div class="mctx">${chip('fantasy')}<span class="mut">Won by ${two(FX.margin(g))}</span></div>${matchRow(g, true)}`).join('')}</section>${more(sorted.length, 'matchup')}</section>`;
      }
      const cards = weeks(M.players, year);
      if (M.sort !== 'old') cards.reverse();
      return `${top(`${M.sort === 'old' ? 'Oldest' : 'Newest'} first · ${span}`)}${cards.slice(0, cap).map(weekCard).join('')}${more(cards.length, 'week')}</section>`;
    }
    // matchups grouped by week, oldest first, shaped enough like a session to sit in the all-sports list
    function weeks(players = [], year = null) {
      const out = [];
      F.games.filter((g) => (!year || g.session === year) && players.every((n) => g.teams.some((t) => t[0] === n))).forEach((g) => {
        const w = out[out.length - 1];
        if (w && w.season === g.season && w.week === g.week) w.games.push(g);
        else out.push({ id: `${g.session.id}-w${g.week}`, sport: 'fantasy', season: g.season, week: g.week, date: g.date, session: g.session, games: [g] });
      });
      return out;
    }
    function weekCard(w) {
      const shut = h.isShut(w.id), n = w.games.length;
      return `<section class="card session${shut ? ' shut' : ''}"><div class="session-head sh2"><div class="sh-l">${chip('fantasy')}<h2>Week ${w.week}, ${w.season}</h2>${shut ? `<span class="mut" style="font-size:14px">${n} matchup${n === 1 ? '' : 's'}</span>` : ''}</div>${h.sessToggle(w.id, 'sb-' + w.id, `Fantasy, week ${w.week}, ${w.season}`)}</div>
        ${shut ? '' : `<div id="sb-${w.id}">${w.games.map((g) => matchRow(g)).join('')}<a href="${seasonHref(w.session, w.week)}" class="fx-link">See the ${w.season} season →</a></div>`}</section>`;
    }

    return { board, season, game, player, matches, weeks, weekCard };
  };
})(this);
