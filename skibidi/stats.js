// Turns the game log (games.json) into per-player and per-sport stats.
// Rules come from the log itself:
//  - a game counts when it was played and include_in_scoring is not false,
//    or when counts_for_individual_stats is true (pickup vs. outsiders);
//  - forfeits, scrimmages and skipped games are shown in Matches but never counted;
//  - "Unknown opponent" names are not crew members.
(function (root) {
  const SPORTS = {
    pickleball: { name: 'Pickleball' },
    basketball: { name: 'Basketball' },
    rocketleague: { name: 'Rocket League' }
  };
  const isOutsider = (n) => /^unknown/i.test(n);

  function build(log) {
    const sessions = [...log.sessions].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    const games = [];
    sessions.forEach((s, si) => {
      s.games.forEach((g) => {
        const teams = g.teams || s.teams;
        const played = (g.status || 'played') === 'played' && g.winner;
        const counted = !!played && (g.include_in_scoring !== false || g.counts_for_individual_stats === true);
        games.push({
          id: `${s.id}#${g.game}`, session: s, order: si * 1000 + g.game,
          date: s.date, sport: s.sport, num: g.game, stage: g.stage || '',
          teams, winner: g.winner, score: g.score, status: g.status || 'played',
          counted, raw: g, box: g.players || null
        });
      });
    });

    const P = {};
    const player = (n) => P[n] || (P[n] = {
      name: n, sports: {}, h2h: {}, partners: {}, titles: [], runnerUps: [], badges: [], results: []
    });
    const sp = (p, sport) => p.sports[sport] || (p.sports[sport] = {
      w: 0, l: 0, pf: 0, pa: 0, gp: 0, pts: 0, ptsGames: 0, fgm: 0, fga: 0, oneM: 0, oneA: 0, twoM: 0, twoA: 0, best: 0
    });

    games.forEach((g) => {
      if (!g.counted) return;
      g.teams.forEach((team, ti) => {
        const won = g.winner === ti + 1;
        const opp = g.teams[1 - ti];
        const mine = g.score ? g.score[ti] : 0, theirs = g.score ? g.score[1 - ti] : 0;
        team.forEach((n) => {
          if (isOutsider(n)) return;
          const p = player(n), s = sp(p, g.sport);
          s.gp++; won ? s.w++ : s.l++;
          s.pf += mine; s.pa += theirs;
          p.results.push({ g, won, team, opp, mine, theirs });
          opp.forEach((o) => {
            if (isOutsider(o)) return;
            const h = p.h2h[o] || (p.h2h[o] = { w: 0, l: 0, last: '' });
            won ? h.w++ : h.l++; h.last = g.date;
          });
          team.forEach((m) => {
            if (m === n || isOutsider(m)) return;
            const k = p.partners[m] || (p.partners[m] = { w: 0, l: 0, sport: g.sport });
            won ? k.w++ : k.l++;
          });
          const b = g.box && g.box[n];
          if (b) {
            if (typeof b.points === 'number') { s.pts += b.points; s.ptsGames++; s.best = Math.max(s.best, b.points); }
            if (typeof b.fga === 'number') { s.fgm += b.fgm; s.fga += b.fga; s.oneM += b.one_made; s.oneA += b.one_attempted; s.twoM += b.two_made; s.twoA += b.two_attempted; }
          }
        });
      });
      // top scorer badge
      if (g.box) {
        const top = Object.entries(g.box).filter(([, b]) => typeof b.points === 'number').sort((a, b) => b[1].points - a[1].points);
        if (top.length && (top.length < 2 || top[0][1].points > top[1][1].points)) {
          player(top[0][0]).badges.push({ kind: 'blue', text: `Led all scorers · ${top[0][1].points} pts, ${fmtDate(g.date)} game ${g.num}` });
        }
      }
    });

    // titles, runner-ups and unbeaten round robins
    sessions.forEach((s) => {
      const name = SPORTS[s.sport] ? SPORTS[s.sport].name : s.sport;
      let ru = s.runners_up;
      if (!ru) {
        const f = s.games.find((g) => g.stage === 'final' && g.winner);
        if (f) ru = (f.teams || s.teams)[2 - f.winner];
      }
      (s.champions || []).forEach((n) => player(n).titles.push({ date: s.date, sport: s.sport, with: s.champions.filter((x) => x !== n) }));
      (ru || []).forEach((n) => player(n).runnerUps.push({ date: s.date, sport: s.sport }));
      (s.round_robin || []).forEach((r) => {
        if (r.losses === 0 && r.wins >= 3) r.team.forEach((n) => player(n).badges.push({ kind: 'blue', text: `Unbeaten round robin · ${name}, ${fmtDate(s.date)}` }));
      });
    });

    Object.values(P).forEach((p) => {
      p.results.sort((a, b) => a.g.order - b.g.order);
      p.w = p.results.filter((r) => r.won).length;
      p.l = p.results.length - p.w;
      p.titles.forEach((t) => p.badges.unshift({ kind: 'gold', text: `Champion · ${SPORTS[t.sport].name}, ${fmtDate(t.date)}` }));
      p.runnerUps.forEach((t) => p.badges.push({ kind: 'plain', text: `Runner-up · ${SPORTS[t.sport].name}, ${fmtDate(t.date)}` }));
      p.initials = p.name.slice(0, 2).toUpperCase();
      p.slug = p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    });

    const boards = {
      pickleball: Object.values(P).filter((p) => p.sports.pickleball).map((p) => ({ p, s: p.sports.pickleball }))
        .sort((a, b) => pct(b.s) - pct(a.s) || b.s.w - a.s.w || (b.s.pf - b.s.pa) - (a.s.pf - a.s.pa)),
      rocketleague: Object.values(P).filter((p) => p.sports.rocketleague).map((p) => ({ p, s: p.sports.rocketleague }))
        .sort((a, b) => pct(b.s) - pct(a.s) || b.s.w - a.s.w || (b.s.pf - b.s.pa) - (a.s.pf - a.s.pa)),
      basketball: Object.values(P).filter((p) => p.sports.basketball).map((p) => ({ p, s: p.sports.basketball }))
        .sort((a, b) => ppg(b.s) - ppg(a.s) || fgp(b.s) - fgp(a.s))
    };
    Object.entries(boards).forEach(([k, list]) => list.forEach((row, i) => { row.p.sports[k].rank = i + 1; row.p.sports[k].of = list.length; }));

    // initials must be unique (Jack and Jadon both start "JA"): fall back to first + last letter
    const seen = {};
    Object.values(P).forEach((p) => { (seen[p.initials] = seen[p.initials] || []).push(p); });
    Object.values(seen).forEach((list) => { if (list.length > 1) list.forEach((p) => { p.initials = (p.name[0] + p.name[p.name.length - 1]).toUpperCase(); }); });

    const last = sessions.length ? sessions[sessions.length - 1].date : '';
    return { sessions, games, players: P, boards, last, SPORTS };
  }

  const pct = (s) => s.w + s.l ? s.w / (s.w + s.l) : 0;
  const ppg = (s) => s.ptsGames ? s.pts / s.ptsGames : 0;
  const fgp = (s) => s.fga ? s.fgm / s.fga : 0;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDate(d) { const [, m, day] = d.split('-').map(Number); return `${MONTHS[m - 1]} ${day}`; }

  const api = { build, pct, ppg, fgp, fmtDate, isOutsider };
  if (typeof module !== 'undefined') module.exports = api; else root.Stats = api;
})(this);
