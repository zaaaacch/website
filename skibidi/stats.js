// Turns the game log (games.json) into per-player and per-sport stats.
// Rules come from the log itself:
//  - a game counts when it was played and include_in_scoring is not false,
//    or when counts_for_individual_stats is true (pickup vs. outsiders);
//  - forfeits, scrimmages and skipped games are shown in Matches but never counted;
//  - "Unknown opponent" names and anyone in the log's `guests` list are not crew members;
//  - a basketball game scored in 2s and 3s (`point_values: [2, 3]`) keeps its real score on its own
//    pages, but every overall stat counts a 2 as 1 and a 3 as 2 (see `overall` below).
(function (root) {
  const SPORTS = {
    pickleball: { name: 'Pickleball' },
    basketball: { name: 'Basketball' },
    rocketleague: { name: 'Rocket League' }
  };
  let guests = new Set();   // from the log being built
  let logYear = '';         // dates outside the latest year in the log are shown with their year
  const isOutsider = (n) => /^unknown/i.test(n) || guests.has(n);

  // "A", "A & B", "A, B & C"
  const list = (names) => names.length < 3 ? names.join(' & ') : names.slice(0, -1).join(', ') + ' & ' + names[names.length - 1];
  // names as shown on the site: "Unknown opponent 1" and "Unknown opponent 2" become "2 unknown players",
  // and an unmapped Rocket League gamertag, "Unknown (tag)", becomes the tag
  function people(team) {
    const tag = (n) => (/^unknown \((.+)\)$/i.exec(n) || [])[1];
    const shown = team.filter((n) => !/^unknown/i.test(n) || tag(n)).map((n) => tag(n) || n);
    const x = team.length - shown.length;
    return x ? [...shown, x === 1 ? 'an unknown player' : `${x} unknown players`] : shown;
  }

  // Anything a session leaves out is worked out from its games: the round robin table (wins, then
  // point difference), the champions and the runners-up. Values written in the log win.
  function complete(s) {
    const add = {};
    const teamsOf = (g) => g.teams || s.teams;
    if (!s.round_robin) {
      const rows = {};
      s.games.filter((g) => g.stage === 'round robin' && (g.status || 'played') === 'played' && g.winner && g.include_in_scoring !== false && g.counts_for_standings !== false)
        .forEach((g) => teamsOf(g).forEach((t, i) => {
          const r = rows[t.slice().sort().join('|')] = rows[t.slice().sort().join('|')] || { team: t, wins: 0, losses: 0, differential: 0 };
          g.winner === i + 1 ? r.wins++ : r.losses++;
          r.differential += g.score[i] - g.score[1 - i];
        }));
      const table = Object.values(rows).sort((a, b) => b.wins / (b.wins + b.losses) - a.wins / (a.wins + a.losses) || b.wins - a.wins || b.differential - a.differential);
      if (table.length) add.round_robin = table.map((r, i) => ({ seed: i + 1, ...r }));
    }
    const final = s.games.filter((g) => g.stage === 'final' && g.winner).pop();
    if (final && !s.champions) add.champions = teamsOf(final)[final.winner - 1];
    if (final && !s.runners_up) add.runners_up = teamsOf(final)[2 - final.winner];
    return Object.keys(add).length ? { ...s, ...add } : s;
  }

  // The version of a game that overall stats read: { score, box, events }. Same as what was
  // logged, except that 2s-and-3s games are converted to 1s and 2s (one point off every basket).
  // With no baskets logged, `overall_score` in the log gives an estimated converted score.
  function overall(g) {
    if (g.overall_score) return { score: g.overall_score, box: null, events: null };
    if ((g.point_values || [])[0] !== 2 || !g.players) return { score: g.score, box: g.players || null, events: g.events || null };
    const made = [0, 0];
    const events = (g.events || []).map((e) => {
      if (e.made) made[e.team - 1]++;
      return { ...e, value: e.value - 1, score_after: [e.score_after[0] - made[0], e.score_after[1] - made[1]] };
    });
    const box = Object.fromEntries(Object.entries(g.players).map(([n, b]) => [n, { points: b.points - b.made_2 - b.made_3, one_made: b.made_2, two_made: b.made_3 }]));
    return { score: [g.score[0] - made[0], g.score[1] - made[1]], box, events };
  }

  function build(log) {
    guests = new Set(log.guests || []);
    const sessions = log.sessions.map(complete).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    logYear = sessions.length ? sessions[sessions.length - 1].date.slice(0, 4) : '';
    const games = [];
    sessions.forEach((s, si) => {
      // play order: log order, except a qualifier (e.g. the play-in) goes right before the game it feeds
      const seq = s.games.slice().sort((a, b) => a.game - b.game);
      s.games.forEach((g) => {
        [].concat(g.qualifier_games || g.qualifier_game || []).forEach((q) => {
          const qi = seq.findIndex((x) => x.game === q), gi = seq.indexOf(g);
          if (qi > gi) { const [m] = seq.splice(qi, 1); seq.splice(gi, 0, m); }
        });
      });
      const pos = new Map(seq.map((g, i) => [g, g.play_order != null ? g.play_order : i + 1]));
      s.games.forEach((g) => {
        const teams = g.teams || s.teams;
        const played = (g.status || 'played') === 'played' && g.winner;
        const counted = !!played && (g.include_in_scoring !== false || g.counts_for_individual_stats === true);
        games.push({
          id: `${s.id}#${g.game}`, session: s, order: si * 1000 + pos.get(g),
          date: s.date, sport: s.sport, num: g.game, stage: g.stage || '',
          teams, winner: g.winner, score: g.score, status: g.status || 'played',
          counted, raw: g, box: g.players || null, overall: overall(g)
        });
      });
    });
    games.sort((a, b) => a.order - b.order); // everything downstream (Elo, streaks, form, latest) reads play order

    const P = {};
    const player = (n) => P[n] || (P[n] = {
      name: n, sports: {}, h2h: {}, partners: {}, titles: [], runnerUps: [], badges: [], hats: [], tops: [], results: []
    });
    const sp = (p, sport) => p.sports[sport] || (p.sports[sport] = {
      w: 0, l: 0, pf: 0, pa: 0, gp: 0, pts: 0, ptsGames: 0, fgm: 0, fga: 0, oneM: 0, oneA: 0, twoM: 0, twoA: 0, best: 0,
      goals: 0, assists: 0, saves: 0, shots: 0, score: 0, mvps: 0, demos: 0, rlGames: 0, bestGoals: 0, boostSum: 0, boostGames: 0
    });

    games.forEach((g) => {
      if (!g.counted) return;
      g.teams.forEach((team, ti) => {
        const won = g.winner === ti + 1;
        const opp = g.teams[1 - ti];
        const mine = g.score ? g.score[ti] : 0, theirs = g.score ? g.score[1 - ti] : 0;
        const os = g.overall.score;
        team.forEach((n) => {
          if (isOutsider(n)) return;
          const p = player(n), s = sp(p, g.sport);
          s.gp++; won ? s.w++ : s.l++;
          s.pf += os ? os[ti] : 0; s.pa += os ? os[1 - ti] : 0;
          p.results.push({ g, won, team, opp, mine, theirs });
          opp.forEach((o) => {
            if (isOutsider(o)) return;
            const h = p.h2h[o] || (p.h2h[o] = { w: 0, l: 0, last: '' });
            won ? h.w++ : h.l++; h.last = g.date;
          });
          team.forEach((m) => {
            if (m === n || isOutsider(m)) return;
            const ps = p.partners[g.sport] || (p.partners[g.sport] = {});
            const k = ps[m] || (ps[m] = { w: 0, l: 0 });
            won ? k.w++ : k.l++;
          });
          const b = g.overall.box && g.overall.box[n];
          if (b && g.sport === 'rocketleague') {
            s.rlGames++; s.goals += b.goals || 0; s.assists += b.assists || 0; s.saves += b.saves || 0; s.shots += b.shots || 0;
            s.score += b.score || 0; s.mvps += b.mvp ? 1 : 0; s.demos += b.demos || 0; s.bestGoals = Math.max(s.bestGoals, b.goals || 0);
            if (typeof b.boost_avg === 'number') { s.boostSum += b.boost_avg; s.boostGames++; }
          } else if (b) {
            if (typeof b.points === 'number') { s.pts += b.points; s.ptsGames++; s.best = Math.max(s.best, b.points); }
            if (typeof b.fga === 'number') { s.fgm += b.fgm; s.fga += b.fga; s.oneM += b.one_made; s.oneA += b.one_attempted; s.twoM += b.two_made; s.twoA += b.two_attempted; }
          }
        });
      });
      // Rocket League badges: MVP and hat tricks
      if (g.box && g.sport === 'rocketleague') {
        Object.entries(g.box).forEach(([n, b]) => {
          if (isOutsider(n)) return;
          if ((b.goals || 0) >= 3) player(n).hats.push({ v: b.goals, g });
        });
      }
      // top scorer badge
      if (g.box && g.sport === 'basketball') {
        const top = Object.entries(g.overall.box).filter(([, b]) => typeof b.points === 'number').sort((a, b) => b[1].points - a[1].points);
        if (top.length && !isOutsider(top[0][0]) && (top.length < 2 || top[0][1].points > top[1][1].points)) {
          player(top[0][0]).tops.push({ v: top[0][1].points, g });
        }
      }
    });

    // titles, runner-ups and unbeaten round robins
    sessions.forEach((s) => {
      const name = SPORTS[s.sport] ? SPORTS[s.sport].name : s.sport;
      const crew = (names) => (names || []).filter((n) => !isOutsider(n));
      crew(s.champions).forEach((n) => player(n).titles.push({ date: s.date, sport: s.sport, with: s.champions.filter((x) => x !== n) }));
      crew(s.runners_up).forEach((n) => player(n).runnerUps.push({ date: s.date, sport: s.sport }));
      (s.round_robin || []).forEach((r) => {
        if (r.losses === 0 && r.wins >= 3) crew(r.team).forEach((n) => player(n).badges.push({ kind: 'blue', text: `Unbeaten round robin · ${name}, ${fmtDate(s.date)}` }));
      });
    });

    Object.values(P).forEach((p) => {
      p.results.sort((a, b) => a.g.order - b.g.order);
      p.w = p.results.filter((r) => r.won).length;
      p.l = p.results.length - p.w;
      // one badge per feat however often it happens, so the list stays short as games add up
      const feat = (list, one, many) => {
        if (!list.length) return;
        const top = list.reduce((a, b) => (b.v >= a.v ? b : a)), when = `${fmtDate(top.g.date)} game ${top.g.num}`;
        p.badges.push({ kind: 'blue', text: list.length === 1 ? one(top.v, when) : many(list.length, top.v, when) });
      };
      feat(p.tops, (v, when) => `Led all scorers · ${v} pts, ${when}`, (n, v, when) => `Led all scorers ${n}× · best ${v} pts, ${when}`);
      feat(p.hats, (v, when) => `Hat trick · ${v} goals, ${when}`, (n, v, when) => `${n} hat tricks · best ${v} goals, ${when}`);
      const rl = p.sports.rocketleague;
      if (rl && rl.mvps) p.badges.push({ kind: 'gold', text: `${rl.mvps}× MVP · Rocket League` });
      p.titles.forEach((t) => p.badges.unshift({ kind: 'gold', text: `Champion · ${SPORTS[t.sport].name}, ${fmtDate(t.date)}` }));
      Object.keys(SPORTS).forEach((k) => {
        const ru = p.runnerUps.filter((t) => t.sport === k);
        if (ru.length) p.badges.push({ kind: 'plain', text: `Runner-up${ru.length > 1 ? ` ${ru.length}×` : ''} · ${SPORTS[k].name}, ${ru.length > 1 ? 'last ' : ''}${fmtDate(ru[ru.length - 1].date)}` });
      });
      p.initials = p.name.slice(0, 2).toUpperCase();
      p.slug = p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    });

    const boards = {
      pickleball: Object.values(P).filter((p) => p.sports.pickleball).map((p) => ({ p, s: p.sports.pickleball }))
        .sort((a, b) => pct(b.s) - pct(a.s) || b.s.w - a.s.w || (b.s.pf - b.s.pa) - (a.s.pf - a.s.pa)),
      rocketleague: Object.values(P).filter((p) => p.sports.rocketleague).map((p) => ({ p, s: p.sports.rocketleague }))
        .sort((a, b) => avgScore(b.s) - avgScore(a.s) || b.s.goals - a.s.goals),
      basketball: Object.values(P).filter((p) => p.sports.basketball).map((p) => ({ p, s: p.sports.basketball }))
        .sort((a, b) => ppg(b.s) - ppg(a.s) || fgp(b.s) - fgp(a.s))
    };
    Object.entries(boards).forEach(([k, list]) => list.forEach((row, i) => { row.p.sports[k].rank = i + 1; row.p.sports[k].of = list.length; }));

    // initials must be unique (Jack and Jadon both start "JA"): fall back to first + last letter
    const seen = {};
    Object.values(P).forEach((p) => { (seen[p.initials] = seen[p.initials] || []).push(p); });
    Object.values(seen).forEach((list) => { if (list.length > 1) list.forEach((p) => { p.initials = (p.name[0] + p.name[p.name.length - 1]).toUpperCase(); }); });

    const last = sessions.length ? sessions[sessions.length - 1].date : '';
    return { sessions, games, players: P, boards, last, SPORTS, isOutsider };
  }

  const pct = (s) => s.w + s.l ? s.w / (s.w + s.l) : 0;
  const ppg = (s) => s.ptsGames ? s.pts / s.ptsGames : 0;
  const fgp = (s) => s.fga ? s.fgm / s.fga : 0;
  const avgScore = (s) => s.rlGames ? s.score / s.rlGames : 0;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDate(d) { const [y, m, day] = d.split('-').map(Number); return `${MONTHS[m - 1]} ${day}${logYear && String(y) !== logYear ? ', ' + y : ''}`; }

  const api = { build, pct, ppg, fgp, avgScore, fmtDate, isOutsider, list, people };
  if (typeof module !== 'undefined') module.exports = api; else root.Stats = api;
})(this);
