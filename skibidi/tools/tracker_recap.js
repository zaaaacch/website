#!/usr/bin/env node
// Turns games from the Hoops scorebook (the phone stat tracker) into a recap for tools/add.js.
//
//   node tools/tracker_recap.js DUMP              list the games in it
//   node tools/tracker_recap.js DUMP ID [ID ...]  print those games as one recap, in that order
//
// DUMP is the tracker's `games` collection, one JSON document per line.
// Assists and rebounds are left out: the site doesn't show them.
const fs = require('fs');
const [file, ...ids] = process.argv.slice(2);
if (!file) { console.error('Usage: node tools/tracker_recap.js DUMP [ID ...]'); process.exit(2); }
const docs = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)).filter((d) => d.data && d.data.log)
  .map((d) => ({ id: d.id, raw: JSON.parse(d.data.json), log: JSON.parse(d.data.log) })).sort((a, b) => a.raw.at - b.raw.at);

if (!ids.length) {
  docs.forEach(({ id, raw, log }) => console.log([id, log.date, raw.del ? 'DELETED' : log.finished ? 'finished' : 'NOT FINISHED', log.score.join('-'), log.teams.map((t) => t.join('/')).join(' vs '),
    `${log.events.length} shots`, log.plays_to_assign ? `${log.plays_to_assign} SHOTS WITH NO PLAYER` : '', log.misses_tracked ? '' : 'MISSES TURNED OFF AT SOME POINT'].filter(Boolean).join(' | ')));
} else {
  const out = [], stop = (m) => { console.error(`ERROR ${m}`); process.exit(1); };
  ids.forEach((id) => {
    const d = docs.find((x) => x.id === id);
    if (!d) stop(`no game ${id}`);
    const { raw, log } = d;
    if (raw.del) stop(`${id} was deleted in the tracker`);
    if (!log.finished) stop(`${id} isn't finished`);
    if (log.plays_to_assign || log.events.some((e) => !e.player)) stop(`${id} has shots with no player`);
    if (out.length && !out[0].startsWith(log.date)) stop(`${id} is from ${log.date}: make one recap per day`);
    if (!out.length) out.push(`${log.date} basketball`);
    out.push('', `${log.teams[0].join('/')} ${log.score.join('-')} ${log.teams[1].join('/')}`);
    if (log.point_values[0] === 2) out.push('values: 2s and 3s');
    if (log.team_names.join() !== 'Blue,Orange') out.push(`team names: ${log.team_names.join(', ')}`);
    const shots = log.events.filter((e) => log.misses_tracked || e.made).map((e) => `${e.player} ${e.made ? '' : 'x'}${e.value}`);
    if (!log.misses_tracked) out.push('makes only');
    for (let i = 0; i < shots.length; i += 12) out.push(`shots: ${shots.slice(i, i + 12).join(', ')}`);
  });
  console.log(out.join('\n'));
}
