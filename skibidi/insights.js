// Derived stats built on top of stats.js: Elo ratings, records, awards,
// streaks and session recaps. Everything is recomputed from the game log on
// every page load, so nothing here ever needs editing by hand.
(function (root) {
  const S = typeof module !== 'undefined' ? require('./stats.js') : root.Stats;
  const SPORTS = ['pickleball', 'basketball', 'rocketleague'];
  const START = 1000;         // everyone's first rating, per sport
  const K = 32;               // how far one game can move a rating
  const MIN_AWARD_SHARE = 0.4; // awards need at least 40% of the most games anyone played

  let isOut = (n) => /^Unknown/i.test(n); // replaced by the log's own rule in build()
  const played = (g) => g.counted && g.status === 'played' && g.winner && g.score;
  const margin = (g) => Math.abs(g.overall.score[0] - g.overall.score[1]); // 2s-and-3s games count as 1s and 2s
  const sum = (a) => a.reduce((x, y) => x + y, 0);

  /* ---------- Elo, one ladder per sport ---------- */
  // Team strength = average rating of its players. Bigger wins move ratings a
  // little more (1x for a 1-point game, up to 1.75x for a blowout).
  function ratings(D) {
    const R = {};   // R[sport][name] = { now, peak, low, history: [{ g, rating, delta, won }] }
    SPORTS.forEach((s) => (R[s] = {}));
    const get = (s, n) => R[s][n] || (R[s][n] = { now: START, peak: START, low: START, history: [] });
    const deltas = new Map(); // game id -> { name: delta }
    D.games.filter(played).forEach((g) => {
      const strength = g.teams.map((t) => {
        const r = t.map((n) => (isOut(n) ? START : get(g.sport, n).now));
        return r.length ? sum(r) / r.length : START;
      });
      const exp0 = 1 / (1 + Math.pow(10, (strength[1] - strength[0]) / 400));
      const mult = Math.min(1.75, 0.75 + 0.25 * Math.log2(margin(g) + 1));
      const d = {};
      g.teams.forEach((t, ti) => {
        const won = g.winner === ti + 1;
        const expected = ti === 0 ? exp0 : 1 - exp0;
        const change = K * mult * ((won ? 1 : 0) - expected);
        t.forEach((n) => {
          if (isOut(n)) return;
          const p = get(g.sport, n);
          p.now += change; p.peak = Math.max(p.peak, p.now); p.low = Math.min(p.low, p.now);
          p.history.push({ g, rating: p.now, delta: change, won });
          d[n] = change;
        });
      });
      deltas.set(g.id, d);
    });
    // rating change over each player's most recent session in that sport
    SPORTS.forEach((s) => Object.values(R[s]).forEach((p) => {
      const last = p.history.length ? p.history[p.history.length - 1].g.session : null;
      p.lastSession = last;
      p.lastSessionDelta = sum(p.history.filter((h) => h.g.session === last).map((h) => h.delta));
    }));
    return { R, deltas, START };
  }

  /* ---------- Streaks and form ---------- */
  function runInfo(results) {
    let cur = 0, best = { w: 0, l: 0 }, run = 0, last = null;
    results.forEach((r) => {
      if (r.won === last) run++; else { run = 1; last = r.won; }
      if (r.won) best.w = Math.max(best.w, run); else best.l = Math.max(best.l, run);
    });
    if (results.length) cur = (last ? 1 : -1) * run;
    return { current: cur, longestWin: best.w, longestLoss: best.l, form: results.slice(-5).map((r) => r.won) };
  }
  function streaks(D) {
    const out = {};
    Object.values(D.players).forEach((p) => {
      const res = p.results.filter((r) => played(r.g));
      const s = { all: runInfo(res) };
      SPORTS.forEach((k) => { const r = res.filter((x) => x.g.sport === k); if (r.length) s[k] = runInfo(r); });
      out[p.name] = s;
    });
    return out;
  }

  /* ---------- Records ---------- */
  // A record is { label, value, text, holders: [{ name, g }] }. Ties are kept.
  function best(list, key, { min = 1, higher = true } = {}) {
    let top = null, holders = [];
    list.forEach((x) => {
      const v = key(x);
      if (v == null || Number.isNaN(v) || v < min) return;
      if (top === null || (higher ? v > top : v < top)) { top = v; holders = [x]; }
      else if (v === top) holders.push(x);
    });
    return top === null ? null : { value: top, holders };
  }
  function lines(D, sport) {
    // one entry per player per game, with that player's box score
    const out = [];
    D.games.filter((g) => played(g) && g.sport === sport && g.overall.box).forEach((g) => {
      g.teams.forEach((t, ti) => t.forEach((n) => {
        if (isOut(n) || !g.overall.box[n]) return;
        out.push({ name: n, g, b: g.overall.box[n], won: g.winner === ti + 1 });
      }));
    });
    return out;
  }
  function comeback(g) {
    // biggest deficit the winner came back from, from the play-by-play
    const ev = g.overall.events; if (!ev || !ev.length) return 0;
    const w = g.winner - 1; let worst = 0;
    ev.forEach((e) => { const s = e.score_after; worst = Math.max(worst, s[1 - w] - s[w]); });
    return worst;
  }
  function biggestRun(g, ev = g.overall.events) {
    if (!ev || !ev.length) return null;
    let prev = [0, 0], run = null, bestRun = null;
    ev.forEach((e) => {
      const s = e.score_after, d = [s[0] - prev[0], s[1] - prev[1]], t = d[0] > 0 ? 0 : d[1] > 0 ? 1 : -1;
      if (t >= 0) { if (run && run.team === t) run.pts += d[t]; else run = { team: t, pts: d[t] }; if (!bestRun || run.pts > bestRun.pts) bestRun = { ...run }; }
      prev = s;
    });
    return bestRun;
  }

  function records(D, rt, st) {
    const out = {};
    const gameRec = (label, games, key, fmt, opts) => {
      const r = best(games, key, opts);
      return r && { label, value: r.value, text: fmt(r.value), holders: r.holders.map((g) => ({ team: g.teams[g.winner - 1], g })) };
    };
    const lineRec = (label, ls, key, fmt, opts) => {
      const r = best(ls, key, opts);
      return r && { label, value: r.value, text: fmt(r.value), holders: r.holders.map((l) => ({ name: l.name, g: l.g })) };
    };
    const streakRec = (sport) => {
      const r = best(Object.entries(st).filter(([, s]) => s[sport]), ([, s]) => s[sport].longestWin, { min: 2 });
      return r && { label: 'Longest win streak', value: r.value, text: `${r.value} straight wins`, holders: r.holders.map(([n]) => ({ name: n })) };
    };
    const peakRec = (sport) => {
      const r = best(Object.entries(rt.R[sport]), ([, p]) => Math.round(p.peak), { min: START + 1 });
      return r && { label: 'Highest rating ever', value: r.value, text: `${r.value}`, holders: r.holders.map(([n]) => ({ name: n })) };
    };
    const games = (s) => D.games.filter((g) => played(g) && g.sport === s);

    const pb = games('pickleball');
    if (pb.length) out.pickleball = [
      gameRec('Biggest win', pb, margin, (v) => `Won by ${v}`),
      gameRec('Longest game', pb, (g) => g.score[0] + g.score[1], (v) => `${v} total points`),
      streakRec('pickleball'), peakRec('pickleball'),
    ].filter(Boolean);

    const bb = games('basketball'), bl = lines(D, 'basketball');
    if (bb.length) out.basketball = [
      lineRec('Most points in a game', bl, (l) => l.b.points, (v) => `${v} pts`),
      lineRec('Best shooting game', bl, (l) => (l.b.fga >= 5 ? Math.round(100 * l.b.fgm / l.b.fga) : null), (v) => `${v}% FG (5+ shots)`),
      lineRec('Most 2s made', bl, (l) => l.b.two_made, (v) => `${v} twos`),
      gameRec('Biggest comeback', bb, comeback, (v) => `From ${v} down`),
      gameRec('Biggest run', bb, (g) => (biggestRun(g) || {}).pts, (v) => `${v}–0 run`, { min: 3 }),
      gameRec('Biggest win', bb, margin, (v) => `Won by ${v}`),
      streakRec('basketball'), peakRec('basketball'),
    ].filter(Boolean);
    // a run belongs to the team that went on it, not always the winner
    if (out.basketball) {
      const run = out.basketball.find((r) => r.label === 'Biggest run');
      if (run) run.holders = run.holders.map((h) => ({ team: h.g.teams[biggestRun(h.g).team], g: h.g }));
    }

    const rg = games('rocketleague'), rl = lines(D, 'rocketleague');
    if (rg.length) out.rocketleague = [
      lineRec('Highest score in a game', rl, (l) => l.b.score, (v) => `${v} points`),
      lineRec('Most goals in a game', rl, (l) => l.b.goals, (v) => `${v} goals`),
      lineRec('Most saves in a game', rl, (l) => l.b.saves, (v) => `${v} saves`),
      lineRec('Most assists in a game', rl, (l) => l.b.assists, (v) => `${v} assists`),
      lineRec('Most demos in a game', rl, (l) => l.b.demos, (v) => `${v} demos`),
      gameRec('Longest overtime', rg, (g) => g.raw.overtime_s, (v) => `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')} of OT`),
      gameRec('Biggest win', rg, margin, (v) => `Won by ${v}`),
      streakRec('rocketleague'), peakRec('rocketleague'),
    ].filter(Boolean);
    return out;
  }

  /* ---------- Awards (per-game averages, with a games-played minimum) ---------- */
  function awards(D, rt) {
    const out = {};
    const per = (sport, fn, { minShare = MIN_AWARD_SHARE, extra } = {}) => {
      const rows = Object.values(D.players).map((p) => {
        const res = p.results.filter((r) => played(r.g) && r.g.sport === sport);
        return { name: p.name, res, n: res.length };
      }).filter((x) => x.n);
      const most = Math.max(0, ...rows.map((x) => x.n));
      const ok = rows.filter((x) => x.n >= Math.max(2, Math.ceil(most * minShare)) && (!extra || extra(x)));
      return best(ok.map((x) => ({ ...x, v: fn(x) })), (x) => x.v, { min: 0.0001 });
    };
    const box = (x, k) => x.res.map((r) => (r.g.overall.box && r.g.overall.box[x.name] ? r.g.overall.box[x.name][k] || 0 : 0));
    // per-game averages only count games that have a scoreboard, same as the leaderboard
    const boxed = (x) => x.res.filter((r) => r.g.box && r.g.box[x.name]).length;
    const avg = (x, k) => (boxed(x) ? sum(box(x, k)) / boxed(x) : null);
    // only games where the stat was actually recorded (a known 0 counts, a missing value doesn't)
    // and only from games with a full shot log, so makes-only games stay out of shot awards
    const known = (x, k) => x.res.map((r) => r.g.box && r.g.box[x.name]).filter((b) => b && typeof b.fga === 'number').map((b) => b[k]).filter((v) => typeof v === 'number');
    const avgKnown = (x, k) => { const v = known(x, k); return v.length ? sum(v) / v.length : null; };
    const tracked = (k) => new Set(D.games.filter((g) => played(g) && g.sport === 'basketball' && g.box && Object.values(g.box).some((b) => typeof b[k] === 'number')).map((g) => g.id)).size;
    const award = (title, desc, r, fmt) => r && { title, desc, value: r.value, text: fmt(r.value), names: r.holders.map((h) => h.name) };

    out.rocketleague = [
      award('The Wall', 'Most saves per game', per('rocketleague', (x) => avg(x, 'saves')), (v) => `${v.toFixed(1)} saves a game`),
      award('Demolition Crew', 'Most demos per game', per('rocketleague', (x) => avg(x, 'demos')), (v) => `${v.toFixed(1)} demos a game`),
      award('Playmaker', 'Most assists per game', per('rocketleague', (x) => avg(x, 'assists')), (v) => `${v.toFixed(1)} assists a game`),
      award('Sniper', 'Best shooting %, 5+ shots', per('rocketleague', (x) => sum(box(x, 'goals')) / sum(box(x, 'shots')), { extra: (x) => sum(box(x, 'shots')) >= 5 }), (v) => `${Math.round(v * 100)}% of shots scored`),
      award('MVP Machine', 'Highest MVP rate', per('rocketleague', (x) => x.res.filter((r) => r.g.box && r.g.box[x.name] && r.g.box[x.name].mvp).length / boxed(x)), (v) => `MVP in ${Math.round(v * 100)}% of games`),
      award('Boost Hoarder', 'Most boost held on average', per('rocketleague', (x) => avg(x, 'boost_avg')), (v) => `${v.toFixed(1)} boost`),
    ].filter(Boolean);

    const withShots = (x) => x.res.some((r) => r.g.box && r.g.box[x.name] && typeof r.g.box[x.name].fga === 'number');
    const fg = (x) => { const m = sum(box(x, 'fgm')), a = sum(box(x, 'fga')); return a >= 10 ? m / a : null; };
    out.basketball = [
      award('Bucket Getter', 'Most points per game', per('basketball', (x) => { const v = x.res.map((r) => ((r.g.overall.box || {})[x.name] || {}).points).filter((n) => typeof n === 'number'); return v.length ? sum(v) / v.length : null; }), (v) => `${v.toFixed(1)} points a game`),
      award('Efficient', 'Best FG %, 10+ shots', per('basketball', fg, { extra: withShots }), (v) => `${Math.round(v * 100)}% from the field`),
      award('Green Light', `Most shots per game (${tracked('fga')} games with a shot log)`, per('basketball', (x) => avgKnown(x, 'fga'), { extra: withShots }), (v) => `${v.toFixed(1)} shots a game`),
      award('Twos Specialist', `Most 2s made (${tracked('two_made')} games with a shot log)`, per('basketball', (x) => sum(known(x, 'two_made')), { extra: withShots }), (v) => `${v} twos`),
    ].filter(Boolean);

    const close = (x) => { const c = x.res.filter((r) => Math.abs(r.mine - r.theirs) <= 2); return c.length >= 2 ? c.filter((r) => r.won).length / c.length : null; };
    out.pickleball = [
      award('Point Machine', 'Most points per game for their team', per('pickleball', (x) => sum(x.res.map((r) => r.mine)) / x.n), (v) => `${v.toFixed(1)} points a game`),
      award('Lockdown', 'Fewest points allowed per game', (() => { const r = per('pickleball', (x) => 100 - sum(x.res.map((q) => q.theirs)) / x.n); return r && { ...r, value: 100 - r.value }; })(), (v) => `${v.toFixed(1)} allowed a game`),
      award('Closer', 'Best record in games decided by 2 or less', per('pickleball', close), (v) => `Wins ${Math.round(v * 100)}% of close ones`),
    ].filter(Boolean);

    // across sports
    const allRows = Object.values(D.players).map((p) => ({ name: p.name, n: p.results.filter((r) => played(r.g)).length }));
    const iron = best(allRows, (x) => x.n);
    const movers = [];
    // only each sport's newest session, so an old jump doesn't hold the award after someone stops playing
    SPORTS.forEach((s) => {
      const newest = D.games.filter((g) => played(g) && g.sport === s).map((g) => g.session).pop();
      Object.entries(rt.R[s]).filter(([, p]) => p.lastSession === newest).forEach(([n, p]) => movers.push({ name: n, sport: s, v: p.lastSessionDelta }));
    });
    const hot = best(movers, (x) => x.v, { min: 1 });
    out.overall = [
      iron && { title: 'Iron Man', desc: 'Most games played, all sports', value: iron.value, text: `${iron.value} games`, names: iron.holders.map((h) => h.name) },
      hot && { title: 'Biggest Mover', desc: 'Largest rating gain in a sport\'s latest session', value: hot.value, text: `+${Math.round(hot.value)} in ${{ pickleball: 'pickleball', basketball: 'basketball', rocketleague: 'Rocket League' }[hot.holders[0].sport]}`, names: hot.holders.map((h) => h.name) },
    ].filter(Boolean);
    return out;
  }

  /* ---------- Session recaps: three short lines per session ---------- */
  // leaders of a { name: value } tally, ties included
  const leaders = (o) => { const e = Object.entries(o); if (!e.length) return null; const v = Math.max(...e.map((x) => x[1])); return { names: e.filter((x) => x[1] === v).map((x) => x[0]), v }; };
  const fold = (t) => S.list(S.people(t));
  const and = (ns) => ns.length < 3 ? ns.join(' and ') : ns.slice(0, -1).join(', ') + ' and ' + ns[ns.length - 1];
  function recap(D, rt, s) {
    const gs = D.games.filter((g) => g.session === s && played(g));
    if (!gs.length) return [];
    const lines = [];
    const team = fold, one = gs.length === 1;
    // player of the night = biggest rating gain this session
    const gain = {};
    gs.forEach((g) => Object.entries(rt.deltas.get(g.id) || {}).forEach(([n, d]) => (gain[n] = (gain[n] || 0) + d)));
    const star = leaders(Object.fromEntries(Object.entries(gain).map(([n, d]) => [n, Math.round(d)])));
    if (s.champions) lines.push(`${team(s.champions)} won it all.`);
    if (s.sport === 'rocketleague') {
      const mvp = {};
      gs.forEach((g) => Object.entries(g.box || {}).forEach(([n, b]) => { if (b.mvp) mvp[n] = (mvp[n] || 0) + 1; }));
      const top = leaders(mvp);
      if (top) lines.push(`${and(top.names)} ${top.names.length > 1 ? 'were each' : 'was'} MVP in ${top.v} of ${gs.length} game${one ? '' : 's'}.`);
      const goals = {};
      gs.forEach((g) => Object.entries(g.box || {}).forEach(([n, b]) => { if (!isOut(n)) goals[n] = (goals[n] || 0) + (b.goals || 0); }));
      const tg = leaders(goals);
      if (tg && tg.v > 0 && !(top && tg.names.join() === top.names.join())) lines.push(`${and(tg.names)} led everyone with ${tg.v} goal${tg.v === 1 ? '' : 's'}${tg.names.length > 1 ? ' each' : ''}.`);
      const ot = gs.filter((g) => g.raw.overtime).length;
      if (ot >= 2) lines.push(`${ot} games went to overtime.`);
    }
    if (s.sport === 'basketball') {
      const pts = {};
      gs.forEach((g) => Object.entries(g.box || {}).forEach(([n, b]) => { if (!isOut(n)) pts[n] = (pts[n] || 0) + (b.points || 0); }));
      const tp = leaders(pts);
      if (tp && tp.v > 0) lines.push(`${and(tp.names)} scored the most: ${tp.v} points${tp.names.length > 1 ? ' each' : ''}.`);
      const runs = gs.map((g) => ({ g, r: biggestRun(g, g.raw.events) })).filter((x) => x.r).sort((a, b) => b.r.pts - a.r.pts)[0];
      if (runs && runs.r.pts >= 5) lines.push(`Biggest run: ${(runs.g.raw.team_names || ['Blue', 'Orange'])[runs.r.team]}, ${runs.r.pts}–0${one ? '' : ` in game ${runs.g.num}`}.`);
    }
    if (s.sport === 'pickleball' && !s.champions) {
      const rec = {};
      gs.forEach((g) => g.teams.forEach((t, ti) => t.forEach((n) => { if (isOut(n)) return; const r = rec[n] || (rec[n] = [0, 0]); r[g.winner === ti + 1 ? 0 : 1]++; })));
      const unbeaten = Object.entries(rec).filter(([, r]) => r[0] >= 2 && r[1] === 0).map(([n]) => n);
      if (unbeaten.length) lines.push(`${and(unbeaten)} went unbeaten.`);
    }
    if (one && !s.champions && lines.length < 3) { const g = gs[0], w = g.winner - 1; lines.push(`${g.raw.team_names ? g.raw.team_names[w] : team(g.teams[w])} won ${g.score[w]}–${g.score[1 - w]}.`); }
    const blow = gs.slice().sort((a, b) => margin(b) - margin(a) || b.num - a.num)[0];
    if (blow && !one && margin(blow) >= 3 && lines.length < 3) lines.push(`Biggest win: ${team(blow.teams[blow.winner - 1])}, ${Math.max(...blow.score)}–${Math.min(...blow.score)}.`);
    if (star && star.v > 0 && star.names.length < 4 && lines.length < 3) lines.push(`Biggest rating jump: ${and(star.names)}, +${star.v}${star.names.length > 1 ? ' each' : ''}.`);
    return lines.slice(0, 3);
  }

  /* ---------- Rivalries: any two players, against each other or together ---------- */
  // close = decided by 2 or less (pickleball, basketball) or by 1 goal (Rocket League)
  const isClose = (g) => margin(g) <= (g.sport === 'rocketleague' ? 1 : 2);
  function rivalry(D, a, b, sport = 'all', mode = 'vs') {
    const side = (g, n) => g.teams.findIndex((t) => t.includes(n));
    const both = D.games.filter((g) => played(g) && (sport === 'all' || g.sport === sport) && side(g, a) >= 0 && side(g, b) >= 0);
    const rows = (list) => list.map((g) => {
      const i = side(g, a);
      return { g, won: g.winner === i + 1, mine: g.score[i], theirs: g.score[1 - i], team: g.teams[i], opp: g.teams[1 - i] };
    });
    const vs = rows(both.filter((g) => side(g, a) !== side(g, b)));
    const with_ = rows(both.filter((g) => side(g, a) === side(g, b)));
    const list = mode === 'with' ? with_ : vs, other = mode === 'with' ? vs : with_;
    const rec = (l) => ({ w: l.filter((r) => r.won).length, l: l.filter((r) => !r.won).length });
    const bySport = SPORTS.map((k) => ({ sport: k, ...rec(list.filter((r) => r.g.sport === k)) })).filter((x) => x.w + x.l);
    const close = list.filter((r) => isClose(r.g));
    const current = (() => { let n = 0; const last = list.length ? list[list.length - 1].won : null; for (let i = list.length - 1; i >= 0 && list[i].won === last; i--) n++; return last === null ? 0 : (last ? n : -n); })();
    const bigWin = (won) => list.filter((r) => r.won === won).sort((x, y) => margin(y.g) - margin(x.g) || y.g.order - x.g.order)[0] || null;
    return { a, b, sport, mode, list, ...rec(list), bySport, close: { list: close, ...rec(close) }, ot: list.filter((r) => r.g.raw.overtime).length,
      other: rec(other), otherCount: other.length, current, bestA: bigWin(true), bestB: bigWin(false), last: list.length ? list[list.length - 1].g : null };
  }
  // the pairings with the most games against each other (ties: closer series first)
  function topRivalries(D, sport = 'all', limit = 6) {
    const pairs = {};
    D.games.filter((g) => played(g) && (sport === 'all' || g.sport === sport)).forEach((g) => {
      g.teams[0].forEach((x) => g.teams[1].forEach((y) => {
        if (isOut(x) || isOut(y)) return;
        const [p, q] = [x, y].sort(), k = p + '|' + q;
        const r = pairs[k] || (pairs[k] = { a: p, b: q, aw: 0, bw: 0 });
        (g.winner === (g.teams[0].includes(p) ? 1 : 2)) ? r.aw++ : r.bw++;
      }));
    });
    return Object.values(pairs).map((r) => ({ ...r, n: r.aw + r.bw }))
      .sort((x, y) => y.n - x.n || Math.abs(x.aw - x.bw) - Math.abs(y.aw - y.bw) || (x.a + x.b).localeCompare(y.a + y.b)).slice(0, limit);
  }

  /* ---------- On this day: same date, earlier years ---------- */
  function onThisDay(D, today = new Date()) {
    const md = `${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const year = today.getFullYear();
    return D.sessions.filter((s) => s.date.slice(5) === md && +s.date.slice(0, 4) < year);
  }

  function build(D) {
    if (D.isOutsider) isOut = D.isOutsider;
    const rt = ratings(D), st = streaks(D);
    const recs = records(D, rt, st);
    // game id -> [{ sport, label, text, who }] for every record set in that game
    const byGame = new Map();
    Object.values(recs).forEach((list) => list.forEach((r) => r.holders.forEach((hd) => {
      if (!hd.g) return;
      if (!byGame.has(hd.g.id)) byGame.set(hd.g.id, []);
      byGame.get(hd.g.id).push({ label: r.label, text: r.text, who: hd.name ? [hd.name] : hd.team, tied: r.holders.length > 1 });
    })));
    return { ratings: rt, streaks: st, records: recs, recordsIn: (g) => byGame.get(g.id) || [], awards: awards(D, rt), recap: (s) => recap(D, rt, s), onThisDay: () => onThisDay(D),
      rivalry: (a, b, sport, mode) => rivalry(D, a, b, sport, mode), topRivalries: (sport, limit) => topRivalries(D, sport, limit) };
  }

  const api = { build, START };
  if (typeof module !== 'undefined') module.exports = api; else root.Insights = api;
})(this);
