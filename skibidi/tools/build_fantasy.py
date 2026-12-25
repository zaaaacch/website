#!/usr/bin/env python3
"""Turns a fantasy league export into the site's data files.

    python tools/build_fantasy.py EXPORT_FOLDER MANAGERS_FILE

EXPORT_FOLDER  the unzipped export (it has a csv/ folder inside)
MANAGERS_FILE  who each league manager is on the site. It holds real names, so it stays out of this
               repo. {"crew": {"Full Name": "Site name"}, "guests": ["Full Name", ...],
               "hide_team_names": [...]}. Guests come out as "Guest 1", "Guest 2" in list order, so
               only ever add to the end. Their names and team names are never written.

Writes fantasy.json (seasons and every matchup) and fantasy/YEAR.json (drafts and weekly lineups,
loaded only when a page needs them). It stops without writing if the numbers don't add up.
"""
import collections, csv, json, os, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
POSTSEASON = ('First round', 'Semifinal', 'Championship', '3rd place game', 'Consolation', 'Placement game')
STARTERS = {'QB': 1, 'WR': 2, 'RB': 2, 'TE': 1, 'K': 1, 'DEF': 1}   # plus one WR/RB flex


def num(v):
    if v in ('', None):
        return None
    f = round(float(v), 2)
    return int(f) if f == int(f) else f


def best_lineup(rows):
    """Most points the roster could have started: the fixed spots, then the best WR or RB left."""
    total, flex = 0, []
    for pos, n in STARTERS.items():
        pts = sorted((r['pts'] or 0 for r in rows if r['pos'] == pos), reverse=True)
        total += sum(p for p in pts[:n] if p > 0)
        if pos in ('WR', 'RB'):
            flex += pts[n:]
    return total + max([0] + flex)


def main(export, managers_file):
    def table(name):
        with open(os.path.join(export, 'csv', name), encoding='utf-8-sig', newline='') as f:
            return list(csv.DictReader(f))
    with open(managers_file, encoding='utf-8') as f:
        who = json.load(f)
    guests = {n: 'Guest %d' % (i + 1) for i, n in enumerate(who['guests'])}
    hidden = set(who.get('hide_team_names', []))
    errors = []

    manager, info = {}, {}
    for r in table('owner-list.csv'):
        key, owner = (int(r['Season']), int(r['Slot'])), r['Owner']
        if owner == 'Unknown':
            owner = 'Unknown %d slot %d' % key
        manager[key] = who['crew'].get(owner) or guests.get(owner)
        if not manager[key]:
            errors.append('%s (%d) is not in the managers file' % (owner, key[0]))
        info[key] = r
    if errors:
        sys.exit('\n'.join(errors))
    crew = set(who['crew'].values())

    lineups = collections.defaultdict(list)
    for r in table('player-weeks.csv'):
        lineups[(int(r['Season']), int(r['Week']), int(r['Slot no.']))].append({
            'name': r['Player'], 'pos': r['Position'], 'nfl': r['NFL team'], 'slot': 'FLEX' if r['Lineup slot'] == 'W/R' else r['Lineup slot'],
            'pts': num(r['Points']), 'proj': num(r['Projected']), 'got': r['Acquired']})
    drafts = collections.defaultdict(list)
    for r in table('drafted-players.csv'):
        drafts[(int(r['Season']), int(r['Slot']))].append([r['Player'], r['Position']])

    games, wins = [], collections.Counter()
    for r in table('matchups.csv'):
        s, w = int(r['Season']), int(r['Week'])
        slots = [int(r['Winner slot']), int(r['Loser slot'])]
        g = {'season': s, 'week': w, 'round': r['Round'], 'teams': [manager[(s, x)] for x in slots]}
        score, proj = [num(r['Winner score']), num(r['Loser score'])], [num(r['Winner projected']), num(r['Loser projected'])]
        if None in score:
            g['winner'] = 1
        else:
            g['score'] = score
            if score[0] <= score[1]:
                errors.append('%d week %d: the winner has the lower score' % (s, w))
        if None not in proj:
            g['projected'] = proj
        if r['Source'].startswith('Worked out'):
            g['estimated'] = True
        if r['Round'] not in POSTSEASON and r['Round'] != 'Regular season':
            errors.append('Unknown round %r' % r['Round'])
        rows = [lineups.get((s, w, x)) for x in slots]
        if all(rows):
            g['best'], g['bench'], g['left'] = [], [], []
            for i, team in enumerate(rows):
                on = [p for p in team if p['slot'] != 'BN']
                off = [p for p in team if p['slot'] == 'BN']
                total = sum(p['pts'] or 0 for p in on)
                if abs(total - score[i]) > .02:
                    errors.append('%d week %d: a lineup adds up to %.2f, not %s' % (s, w, total, score[i]))
                pick = lambda ps: (lambda p: [p['name'], p['pos'], p['pts'] or 0])(max(ps, key=lambda p: p['pts'] or 0)) if ps else None
                g['best'].append(pick(on))
                g['bench'].append(pick(off))
                g['left'].append(num(max(0, best_lineup(team) - total)))
        if r['Round'] == 'Regular season':
            wins[(s, slots[0], 'w')] += 1
            wins[(s, slots[1], 'l')] += 1
        games.append(g)
    order = {r: i for i, r in enumerate(('Championship', '3rd place game', 'Semifinal', 'First round', 'Regular season', 'Placement game', 'Consolation'))}
    games.sort(key=lambda g: (g['season'], g['week'], order[g['round']]))

    seasons = collections.defaultdict(list)
    for r in table('season-standings.csv'):
        key = (int(r['Season']), int(r['Slot']))
        if [wins[key + ('w',)], wins[key + ('l',)]] != [int(r['Wins']), int(r['Losses'])]:
            errors.append('%s slot %s: matchups give a different record than the standings' % (r['Season'], r['Slot']))
        t = {'manager': manager[key], 'points_for': num(r['Points for']), 'points_against': num(r['Points against'])}
        if t['manager'] in crew:
            if r['Team'] not in hidden:
                t['team'] = r['Team']
            old = [n for n in info[key]['All team names that season'].split(' / ') if n and n != r['Team'] and n not in hidden]
            if old:
                t['also'] = old
        if r['Playoff seed']:
            t['seed'] = int(r['Playoff seed'])
        if r['Final place']:
            t['finish'] = int(r['Final place'])
        got = collections.Counter()
        for (s, w, x), team in lineups.items():
            if (s, x) == key and t['manager'] in crew:
                for p in team:
                    if p['slot'] != 'BN':
                        got[p['got'].lower()] += p['pts'] or 0
        if got:
            t['points_from'] = {k: num(v) for k, v in sorted(got.items())}
        seasons[key[0]].append(t)

    stars = collections.defaultdict(lambda: collections.defaultdict(lambda: [0, 0]))
    for (s, w, x), team in lineups.items():
        if manager[(s, x)] in crew:
            for p in team:
                if p['slot'] != 'BN':
                    e = stars[manager[(s, x)]][(p['name'], p['pos'])]
                    e[0] += 1
                    e[1] += p['pts'] or 0
    top = {m: [[n, pos, c, num(pts)] for (n, pos), (c, pts) in sorted(ps.items(), key=lambda e: -e[1][1])[:10]] for m, ps in sorted(stars.items())}

    if errors:
        sys.exit('Nothing written:\n' + '\n'.join(errors[:40]))

    dump = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(ROOT, 'fantasy.json'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('{"schema_version":1,\n"seasons":[\n')
        f.write(',\n'.join('{"season":%d,"lineups":%s,"teams":[\n%s]}' % (s, dump(any(k[0] == s for k in lineups)), ',\n'.join(map(dump, ts))) for s, ts in sorted(seasons.items())))
        f.write('],\n"stars":{\n' + ',\n'.join('%s:%s' % (dump(m), dump(v)) for m, v in top.items()))
        f.write('},\n"games":[\n' + ',\n'.join(map(dump, games)) + ']}\n')
    os.makedirs(os.path.join(ROOT, 'fantasy'), exist_ok=True)
    for s in sorted({k[0] for k in lineups}):
        weeks = collections.defaultdict(dict)
        for (y, w, x), team in sorted(lineups.items()):
            if y == s:
                weeks[str(w)][manager[(y, x)]] = [[p['name'], p['pos'], p['nfl'], p['slot'], p['pts'], p['proj'], p['got'][0]] for p in team]
        with open(os.path.join(ROOT, 'fantasy', '%d.json' % s), 'w', encoding='utf-8', newline='\n') as f:
            f.write('{"season":%d,\n"draft":{\n' % s)
            f.write(',\n'.join('%s:%s' % (dump(manager[k]), dump(v)) for k, v in sorted(drafts.items()) if k[0] == s))
            f.write('},\n"weeks":{\n' + ',\n'.join('%s:{\n%s}' % (dump(w), ',\n'.join('%s:%s' % (dump(m), dump(v)) for m, v in ms.items())) for w, ms in weeks.items()) + '}}\n')
    print('%d seasons, %d matchups, %d weekly lineups written. Now run: node tools/update.js' % (len(seasons), len(games), len(lineups)))


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
