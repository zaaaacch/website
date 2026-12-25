// Fantasy football: turns fantasy.json into standings, ratings, streaks, records and awards.
// Same rule as the other sports: everything is worked out from the matchups, nothing is typed in.
//  - `guests` in the log are league managers outside the crew. They're shown by name and count in every
//    rating, standing and matchup, but never get a page, a leaderboard spot, a record or an award.
//  - a manager's record is the regular season, the way fantasy leagues keep it. Ratings, streaks and
//    head-to-heads also count the postseason.
//  - fantasy never adds to anyone's overall record, Iron Man or the "all sports" rivalries.
(function (root) {
  const START = 1000, K = 32;   // same ladder as insights.js
  const CLOSE = 5;              // a matchup decided by 5 points or less
  const FULL_SEASON = 14;       // awards need one full regular season
  const PLAYOFFS = ['First round', 'Semifinal', 'Championship'];
  let guests = new Set();       // from the log being built
  const isGuest = (n) => guests.has(n);
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const r2 = (n) => Math.round(n * 100) / 100;
  const margin = (g) => (g.score ? r2(Math.abs(g.score[0] - g.score[1])) : null);
  const slug = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
  const gameSlug = (g) => `fantasy-${g.season}-w${g.week}-${g.teams.map((t) => slug(t[0])).join('-')}`;

  // current streak (minus = losses), longest runs and the last five
  function runs(results) {
    let n = 0, last = null, w = 0, l = 0;
    results.forEach((r) => { n = r.won === last ? n + 1 : 1; last = r.won; if (last) w = Math.max(w, n); else l = Math.max(l, n); });
    return { current: last ? n : -n || 0, longestWin: w, longestLoss: l, form: results.slice(-5).map((r) => r.won) };
  }

  function build(log) {
    guests = new Set(log.guests || []);
    /* ---------- seasons and matchups ---------- */
    const seasons = log.seasons.slice().sort((a, b) => a.season - b.season).map((s) => ({
      season: s.season, id: `fantasy-${s.season}`, sport: 'fantasy', date: `${s.season}-09-01`, lineups: !!s.lineups, teams: s.teams.map((t) => ({ ...t }))
    }));
    const games = log.games.map((x) => {
      const session = seasons.find((s) => s.season === x.season);
      return {
        season: x.season, week: x.week, session, sport: 'fantasy', stage: x.round === 'Regular season' ? '' : x.round, teams: x.teams.map((n) => [n]),
        score: x.score || null, winner: x.winner || (x.score[0] === x.score[1] ? 0 : x.score[0] > x.score[1] ? 1 : 2), projected: x.projected || null,
        best: x.best || null, bench: x.bench || null, left: x.left || null, estimated: !!x.estimated,
        post: x.round !== 'Regular season', playoff: PLAYOFFS.includes(x.round)
      };
    }).sort((a, b) => a.season - b.season || a.week - b.week);
    games.forEach((g, i) => { g.id = gameSlug(g); g.order = i; });

    /* ---------- ratings: one Elo ladder for the whole league, carried across seasons ---------- */
    const R = {}, deltas = new Map(), results = {};
    const get = (n) => R[n] || (R[n] = { now: START, peak: START, low: START, history: [] });
    games.filter((g) => g.winner).forEach((g) => {
      const [a, b] = g.teams.map((t) => get(t[0])), before = [a.now, b.now];
      const exp = 1 / (1 + Math.pow(10, (before[1] - before[0]) / 400));
      // fantasy margins run about ten times bigger than the other sports, so they're scaled down
      const mult = g.score ? Math.min(1.75, 0.75 + 0.25 * Math.log2(margin(g) / 10 + 1)) : 1;
      const change = K * mult * ((g.winner === 1 ? 1 : 0) - exp), d = {};
      [a, b].forEach((p, i) => {
        const n = g.teams[i][0], won = g.winner === i + 1;
        d[n] = i ? -change : change;
        p.now += d[n]; p.peak = Math.max(p.peak, p.now); p.low = Math.min(p.low, p.now);
        p.history.push({ g, rating: p.now, delta: d[n], won });
        (results[n] = results[n] || []).push({ g, i, won, team: g.teams[i], opp: g.teams[1 - i], mine: g.score ? g.score[i] : null, theirs: g.score ? g.score[1 - i] : null });
      });
      deltas.set(g.id, d);
    });
    Object.values(R).forEach((p) => { const h = p.history[p.history.length - 1]; p.lastSession = h.g.session; p.lastSessionDelta = h.delta; });

    /* ---------- season tables ---------- */
    seasons.forEach((s) => {
      const gs = games.filter((g) => g.session === s), reg = gs.filter((g) => !g.post);
      s.games = gs;
      s.weeks = [...new Set(gs.map((g) => g.week))];
      s.lastWeek = s.weeks[s.weeks.length - 1];
      const final = gs.find((g) => g.stage === 'Championship' && g.winner), third = gs.find((g) => g.stage === '3rd place game' && g.winner);
      s.done = !!final;
      s.champion = final ? final.teams[final.winner - 1][0] : null;
      s.runnerUp = final ? final.teams[2 - final.winner][0] : null;
      s.third = third ? third.teams[third.winner - 1][0] : null;
      s.teams.forEach((t) => {
        const rs = (results[t.manager] || []).filter((r) => r.g.session === s), mine = rs.filter((r) => !r.g.post), post = rs.filter((r) => r.g.post);
        t.w = mine.filter((r) => r.won).length; t.l = mine.length - t.w;
        t.pw = post.filter((r) => r.won).length; t.pl = post.length - t.pw;
        // the league's own totals win: they include stat corrections made after the weekly scores
        if (t.points_for == null) t.points_for = r2(sum(mine.map((r) => r.mine || 0)));
        if (t.points_against == null) t.points_against = r2(sum(mine.map((r) => r.theirs || 0)));
        t.ppg = mine.length ? t.points_for / mine.length : 0;
        // expected wins: how often this score would have won against everyone else that week
        t.expected = sum(mine.map((r) => {
          const all = reg.filter((g) => g.week === r.g.week).flatMap((g) => g.score || []);
          return all.length > 1 ? (all.filter((x) => x < r.mine).length + (all.filter((x) => x === r.mine).length - 1) / 2) / (all.length - 1) : 0;
        }));
        t.luck = t.w - t.expected;
        const lost = rs.some((r) => r.g.playoff && !r.won);
        t.alive = !s.done && reg.length > 0 && gs.some((g) => g.playoff) && t.seed <= gs.filter((g) => g.stage === 'First round').length + 4 && !lost;
      });
      s.teams.sort((a, b) => (a.finish || 99) - (b.finish || 99) || (a.seed || 99) - (b.seed || 99) || b.w - a.w || b.points_for - a.points_for);
    });

    /* ---------- one manager over any set of seasons ---------- */
    function totals(name, season) {
      const ts = seasons.filter((s) => !season || s === season).map((s) => ({ s, t: s.teams.find((t) => t.manager === name) })).filter((x) => x.t);
      const rs = (results[name] || []).filter((r) => !season || r.g.session === season), scored = rs.filter((r) => r.mine != null);
      const left = rs.filter((r) => r.g.left), add = (k) => sum(ts.map((x) => x.t[k] || 0));
      const from = {};
      ts.forEach(({ t }) => Object.entries(t.points_from || {}).forEach(([k, v]) => { from[k] = (from[k] || 0) + v; }));
      const w = add('w'), l = add('l');
      return {
        name, seasons: ts, w, l, pw: add('pw'), pl: add('pl'), pf: add('points_for'), pa: add('points_against'), expected: add('expected'), luck: add('luck'),
        ppg: w + l ? add('points_for') / (w + l) : 0, high: scored.length ? Math.max(...scored.map((r) => r.mine)) : null, low: scored.length ? Math.min(...scored.map((r) => r.mine)) : null,
        titles: ts.filter((x) => x.s.champion === name).length, finals: ts.filter((x) => [x.s.champion, x.s.runnerUp].includes(name)).length,
        finish: Math.min(...ts.map((x) => x.t.finish || Infinity)), from,
        leftGames: left.length, left: left.length ? sum(left.map((r) => r.g.left[r.i])) / left.length : null,
        // share of the points their roster could have scored
        sharp: left.length ? sum(left.map((r) => r.mine)) / sum(left.map((r) => r.mine + r.g.left[r.i])) : null
      };
    }
    const crew = Object.keys(results).filter((n) => !isGuest(n));
    const board = crew.map((n) => totals(n)).sort((a, b) => b.w / (b.w + b.l || 1) - a.w / (a.w + a.l || 1) || b.w - a.w || b.ppg - a.ppg);
    const streaks = Object.fromEntries(crew.map((n) => [n, runs(results[n])]));

    /* ---------- records: crew only ---------- */
    // pick the best entry; ties are kept
    const top = (list, key, higher = true) => {
      const ok = list.filter((x) => key(x) != null && Number.isFinite(key(x)));
      if (!ok.length) return null;
      const v = ok.map(key).reduce((a, b) => (higher ? Math.max(a, b) : Math.min(a, b)));
      return { v, hits: ok.filter((x) => key(x) === v) };
    };
    const rows = crew.flatMap((n) => results[n].filter((r) => r.mine != null).map((r) => ({ name: n, ...r })));
    const wins = rows.filter((r) => r.won), losses = rows.filter((r) => !r.won);
    const years = board.flatMap((b) => b.seasons.filter((x) => x.t.w + x.t.l >= FULL_SEASON).map((x) => ({ name: b.name, season: x.s, t: x.t })));
    const rec = (label, r, text, holder) => r && { label, value: r.v, text: text(r.v, r.hits[0]), holders: r.hits.map(holder || ((h) => ({ name: h.name, g: h.g }))) };
    const pts = (v) => `${v.toFixed(2)} pts`, inYear = (h) => ({ name: h.name, season: h.season });
    const star = (k) => (v, h) => `${v} pts, ${h.g[k][h.i][0]}`;
    const records = [
      rec('Highest score', top(rows, (r) => r.mine), pts),
      rec('Biggest blowout', top(wins, (r) => margin(r.g)), (v) => `Won by ${v.toFixed(2)}`),
      rec('Closest win', top(wins, (r) => margin(r.g), false), (v) => `Won by ${v.toFixed(2)}`),
      rec('Highest score in a loss', top(losses, (r) => r.mine), pts),
      rec('Lowest score in a win', top(wins, (r) => r.mine, false), pts),
      rec('Lowest score', top(rows, (r) => r.mine, false), pts),
      rec('Best player game', top(rows.filter((r) => r.g.best), (r) => r.g.best[r.i][2]), star('best')),
      rec('Best game left on the bench', top(rows.filter((r) => r.g.bench && r.g.bench[r.i]), (r) => r.g.bench[r.i][2]), star('bench')),
      rec('Best season', top(years, (y) => y.t.w / (y.t.w + y.t.l)), (v, h) => `${h.t.w}–${h.t.l}`, inYear),
      rec('Most points in a season', top(years, (y) => y.t.points_for), (v) => `${v.toFixed(2)} pts`, inYear),
      rec('Longest win streak', top(crew.map((name) => ({ name })), (x) => streaks[x.name].longestWin), (v) => `${v} straight wins`),
      rec('Highest rating ever', top(crew.map((name) => ({ name })), (x) => Math.round(R[x.name].peak)), (v) => `${v}`)
    ].filter(Boolean);
    const byGame = new Map();
    records.forEach((r) => r.holders.forEach((h) => { if (h.g) byGame.set(h.g.id, [...(byGame.get(h.g.id) || []), { label: r.label, text: r.text, who: [h.name], tied: r.holders.length > 1 }]); }));

    /* ---------- awards: crew only, one full season to qualify ---------- */
    const ok = board.filter((b) => b.w + b.l >= FULL_SEASON), per = (b) => b.seasons.length;
    const gifts = (b) => { const all = sum(Object.values(b.from)); return all ? (b.from.pickup || 0) / all : null; };
    const heart = (b) => results[b.name].filter((r) => !r.won && margin(r.g) != null && margin(r.g) <= CLOSE).length;
    const award = (title, desc, r, text) => r && r.v > 0 && { title, desc, value: r.v, text: text(r.v, r.hits[0]), names: r.hits.map((h) => h.name) };
    const awards = [
      award('Dynasty', 'Most championships', top(ok, (b) => b.titles), (v) => `${v} title${v === 1 ? '' : 's'}`),
      award('Point Machine', 'Most points per game', top(ok, (b) => b.ppg), (v) => `${v.toFixed(1)} points a game`),
      award('Playoff Riser', 'Most postseason wins', top(ok, (b) => b.pw), (v, b) => `${b.pw}–${b.pl} after the regular season`),
      award('Horseshoe', 'Most wins above expected per season', top(ok, (b) => b.luck / per(b)), (v) => `+${v.toFixed(1)} lucky wins a season`),
      award('Robbed', 'Most wins below expected per season', top(ok, (b) => -b.luck / per(b)), (v) => `−${v.toFixed(1)} unlucky wins a season`),
      award('Sharp Shooter', 'Closest to their best possible lineup', top(ok, (b) => b.sharp), (v) => `${(100 * v).toFixed(1)}% of possible points`),
      award('Bench Warmer', 'Most points left on the bench', top(ok, (b) => b.left), (v) => `${v.toFixed(1)} left a game`),
      award('Waiver Wizard', 'Biggest share of points from pickups', top(ok, gifts), (v) => `${Math.round(100 * v)}% from the waiver wire`),
      award('Heartbreaker', `Most losses by ${CLOSE} points or less`, top(ok, heart), (v) => `${v} close losses`)
    ].filter(Boolean);

    /* ---------- rivalries: same shape as Insights.rivalry ---------- */
    const count = (l) => ({ w: l.filter((r) => r.won).length, l: l.filter((r) => !r.won).length });
    function rivalry(a, b) {
      const list = (results[a] || []).filter((r) => r.opp[0] === b), close = list.filter((r) => r.mine != null && margin(r.g) <= CLOSE);
      const big = (won) => list.filter((r) => r.won === won && r.mine != null).sort((x, y) => margin(y.g) - margin(x.g))[0] || null;
      const c = count(list);
      return { a, b, sport: 'fantasy', mode: 'vs', list, ...c, bySport: c.w + c.l ? [{ sport: 'fantasy', ...c }] : [], close: { list: close, ...count(close) }, ot: 0,
        post: list.filter((r) => r.g.post).length, other: { w: 0, l: 0 }, otherCount: 0, current: runs(list).current, bestA: big(true), bestB: big(false), last: list.length ? list[list.length - 1].g : null };
    }
    function topRivalries(limit) {
      const out = [];
      crew.slice().sort().forEach((a, i, all) => all.slice(i + 1).forEach((b) => { const r = rivalry(a, b); if (r.w + r.l) out.push({ a, b, aw: r.w, bw: r.l, n: r.w + r.l }); }));
      return out.sort((x, y) => y.n - x.n || Math.abs(x.aw - x.bw) - Math.abs(y.aw - y.bw) || (x.a + x.b).localeCompare(y.a + y.b)).slice(0, limit);
    }

    return { seasons, games, crew, board, results, streaks, records, awards, totals, rivalry, topRivalries, ratings: { R, deltas, START }, stars: log.stars || {}, recordsIn: (g) => byGame.get(g.id) || [] };
  }

  const api = { build, isGuest, margin, gameSlug, runs, CLOSE, START };
  if (typeof module !== 'undefined') module.exports = api; else root.Fantasy = api;
})(this);
