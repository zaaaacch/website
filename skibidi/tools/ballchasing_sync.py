"""Uploads Rocket League replays to ballchasing.com and turns them into
Rocket League sessions in ../games.json.

  python ballchasing_sync.py setkey     save your ballchasing upload key (asked for, never shown)
  python ballchasing_sync.py            upload new replays, fetch stats, rebuild Rocket League in games.json
  python ballchasing_sync.py --dry-run  show what would be uploaded, change nothing

The key is kept in %USERPROFILE%\\.ballchasing_key, outside the repo.
Gamertag -> name mapping lives in rl_players.json (next to this script).
Uploads are unlisted: only people with a replay's link can see it.
"""
import getpass, glob, json, os, sys, time, urllib.error, urllib.request, uuid
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
GAMES = os.path.join(HERE, '..', 'games.json')
UPLOADS = os.path.join(HERE, 'ballchasing_uploads.json')   # replay file name -> ballchasing id
CACHE = os.path.join(HERE, 'cache')                         # raw ballchasing JSON, not committed
PLAYERS = os.path.join(HERE, 'rl_players.json')
OVERRIDES = os.path.join(HERE, 'rl_overrides.json')        # per-replay fixes: played_at, title
KEYFILE = os.path.join(os.path.expanduser('~'), '.ballchasing_key')
DEMOS = [os.path.join(os.path.expanduser('~'), 'Documents', 'My Games', 'Rocket League', 'TAGame', d) for d in ('Demos', 'DemosEpic')]
API = 'https://ballchasing.com/api'
VISIBILITY = 'unlisted'


def load(path, default):
    try:
        with open(path, encoding='utf-8') as f: return json.load(f)
    except FileNotFoundError: return default


def save(path, data):
    with open(path, 'w', encoding='utf-8') as f: json.dump(data, f, indent=2, ensure_ascii=False); f.write('\n')


def tidy(x):
    """51.0 -> 51, the way tools/add.js writes it, so the two never rewrite each other's lines."""
    if isinstance(x, dict): return {k: tidy(v) for k, v in x.items()}
    if isinstance(x, list): return [tidy(v) for v in x]
    return int(x) if isinstance(x, float) and x.is_integer() else x


def key():
    k = os.environ.get('BALLCHASING_API_KEY') or (open(KEYFILE).read().strip() if os.path.exists(KEYFILE) else '')
    if not k: sys.exit('No ballchasing key yet. Run:  python ballchasing_sync.py setkey')
    return k


class QuotaError(Exception): pass


def call(method, url, k, body=None, ctype=None):
    for attempt in range(10):
        req = urllib.request.Request(url, data=body, method=method, headers={'Authorization': k, 'User-Agent': 'skibidi-stats-sync'})
        if ctype: req.add_header('Content-Type', ctype)
        try:
            with urllib.request.urlopen(req, timeout=60) as r: return r.status, json.loads(r.read() or b'{}')
        except urllib.error.HTTPError as e:
            data = json.loads(e.read() or b'{}') if e.headers.get('Content-Type', '').startswith('application/json') else {}
            if e.code == 429 and data.get('window') == 'day':  # daily quota: retrying won't help
                raise QuotaError(data.get('error') or 'daily upload quota reached')
            if e.code == 429:  # rate limited: back off, honouring Retry-After when given
                wait = int(e.headers.get('Retry-After') or 0) or min(120, 5 * 2 ** attempt)
                print(f'    ballchasing says slow down, waiting {wait}s...', flush=True); time.sleep(wait); continue
            return e.code, data
    return 429, {}


def upload(path, k):
    boundary = uuid.uuid4().hex
    with open(path, 'rb') as f: data = f.read()
    body = (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{os.path.basename(path)}"\r\n'
            'Content-Type: application/octet-stream\r\n\r\n').encode() + data + f'\r\n--{boundary}--\r\n'.encode()
    code, res = call('POST', f'{API}/v2/upload?visibility={VISIBILITY}', k, body, f'multipart/form-data; boundary={boundary}')
    if code in (201, 409) and res.get('id'): return res['id'], code == 409
    raise RuntimeError(f'upload of {os.path.basename(path)} failed: HTTP {code} {res}')


def fetch(rid, k):
    p = os.path.join(CACHE, f'{rid}.json')
    if os.path.exists(p):
        d = load(p, None)
        if d and d.get('status') == 'ok': return d
    for _ in range(20):
        code, d = call('GET', f'{API}/replays/{rid}', k)
        if code == 200 and d.get('status') == 'ok':
            os.makedirs(CACHE, exist_ok=True); save(p, d); return d
        if code == 200 and d.get('status') == 'failed': raise RuntimeError(f'ballchasing could not parse replay {rid}')
        time.sleep(3)
    raise RuntimeError(f'replay {rid} still processing; run the script again in a minute')


def from_file(path):
    """Final score and each player's team straight from the replay file. Ballchasing re-sorts
    players by their last team, which is wrong when someone switches sides mid-game."""
    try:
        from replay_header import read
        m = read(path)
        return {'score': m['score'], 'teams': {p['name'].lower(): p['team'] for p in m['players'] if p.get('name') and p.get('team') in (0, 1)}}
    except Exception:
        return None


def to_game(d, names, real=None):
    ft = (real or {}).get('teams', {})
    real = (real or {}).get('score')
    lookup = {k.lower(): v for k, v in names.items() if not k.startswith('_')}
    unknown = {}
    def who(p):
        tag = p.get('name') or '?'
        n = lookup.get(tag.lower())
        if n and n != '?': return n
        return unknown.setdefault(tag, f'Unknown ({tag})')
    teams, box, goals = [[], []], {}, []
    for i, side in enumerate(('blue', 'orange')):
        t = d.get(side, {})
        goals.append(t.get('stats', {}).get('core', {}).get('goals', 0))
        for p in t.get('players', []):
            n, s = who(p), p.get('stats', {})
            team = ft.get((p.get('name') or '').lower(), i)  # the replay file's team wins
            secs = max(0, (p.get('end_time') or 0) - (p.get('start_time') or 0))
            if n in box:  # same person listed twice (rejoined): keep the longer stint
                if secs <= box[n]['seconds']: continue
                teams[box[n]['_team']].remove(n)
            c, b, m, dm = s.get('core', {}), s.get('boost', {}), s.get('movement', {}), s.get('demo', {})
            box[n] = {'_team': team, 'gamertag': p.get('name'), 'goals': c.get('goals', 0), 'assists': c.get('assists', 0),
                      'saves': c.get('saves', 0), 'shots': c.get('shots', 0), 'score': c.get('score', 0), 'mvp': bool(p.get('mvp') or c.get('mvp')),
                      'demos': dm.get('inflicted', 0), 'demos_taken': dm.get('taken', 0),
                      'boost_avg': round(b.get('avg_amount', 0), 1), 'boost_stolen': b.get('amount_stolen', 0),
                      'supersonic_s': round(m.get('time_supersonic_speed', 0), 1), 'avg_speed': m.get('avg_speed', 0), 'seconds': round(secs)}
            teams[team].append(n)
    for v in box.values(): v.pop('_team')
    if real and real != goals:
        note = f'score from the replay file ({real[0]}-{real[1]}); ballchasing showed {goals[0]}-{goals[1]} because a player switched teams'
        goals = real
    else: note = None
    return {
        'teams': teams, 'score': goals, **({'note': note} if note else {}), 'winner': 1 if goals[0] > goals[1] else 2,
        'status': 'played', 'include_in_scoring': True, 'stage': '',
        'overtime': bool(d.get('overtime')), 'overtime_s': d.get('overtime_seconds'), 'clock_s': 300 + (d.get('overtime_seconds') or 0), 'duration_s': d.get('duration'), 'map': d.get('map_name'),
        'ballchasing_id': d['id'], 'link': f"https://ballchasing.com/replay/{d['id']}", 'played_at': d.get('date'),
        'players': box, 'score_source': 'ballchasing.com'
    }, sorted(unknown)


def night_of(iso):
    """Session date in Eastern time; games before 6am count as the previous night."""
    from datetime import datetime, timedelta, timezone
    if not iso: return ''
    t = datetime.fromisoformat(iso.replace('Z', '+00:00'))
    try:
        from zoneinfo import ZoneInfo
        t = t.astimezone(ZoneInfo('America/New_York'))
    except Exception:  # no tz database on this PC: EST/EDT by month
        t = t.astimezone(timezone(timedelta(hours=-4 if 3 < t.month < 11 else -5)))
    return (t - timedelta(hours=6)).date().isoformat()


def rebuild(k):
    names = load(PLAYERS, {})
    ups = load(UPLOADS, {})
    fixes = load(OVERRIDES, {})
    log = load(GAMES, None)
    logged = {g['ballchasing_id']: g for s in log['sessions'] for g in s['games'] if g.get('ballchasing_id')}
    games, unknown = [], set()
    files = [f for d in DEMOS for f in glob.glob(os.path.join(d, '*.replay'))]
    by_rid = defaultdict(set)
    for fn, r in ups.items(): by_rid[r].add(fn)
    for rid in sorted(set(ups.values())):
        path = next((f for f in files if os.path.basename(f) in by_rid.get(rid, ())), None)
        g, u = to_game(fetch(rid, k), names, from_file(path) if path else None)
        old = logged.get(rid)
        if not path and old and not u and set(old['players']) == set(g['players']):
            # the replay file is gone from this PC, so ballchasing's teams can't be checked: keep what was logged
            g.update({f: old[f] for f in ('teams', 'score', 'winner') })
            if old.get('note'): g['note'] = old['note']
        g.update({k2: v for k2, v in fixes.get(rid, {}).items() if k2 in ('played_at', 'title')})
        games.append(g); unknown.update(u)
    by_day = defaultdict(list)
    for g in games: by_day[night_of(g['played_at'])].append(g)
    log['sessions'] = [s for s in log['sessions'] if not (s.get('sport') == 'rocketleague' and s.get('source') == 'ballchasing')]
    for day, gs in sorted(by_day.items()):
        gs.sort(key=lambda g: g['played_at'] or '')
        for i, g in enumerate(gs): g['game'] = i + 1
        log['sessions'].append({'id': f'{day}-rocketleague-01', 'date': day, 'sport': 'rocketleague', 'source': 'ballchasing',
                                'format': 'Private matches, mixed teams', 'games': gs})
    log['sessions'].sort(key=lambda s: s['date'])
    save(GAMES, tidy(log))
    print(f'games.json: {len(games)} Rocket League games in {len(by_day)} session(s)')
    if unknown: print('Gamertags not in rl_players.json (shown as Unknown):', ', '.join(sorted(unknown)))


def main():
    if sys.argv[1:2] == ['setkey']:
        k = getpass.getpass('Paste your ballchasing upload key (it will not show): ').strip()
        code, me = call('GET', f'{API}/', k)
        if code != 200: sys.exit(f'ballchasing rejected that key (HTTP {code}). Nothing saved.')
        with open(KEYFILE, 'w') as f: f.write(k)
        print(f"Key saved for ballchasing account '{me.get('name') or me.get('steam_name') or '?'}'.")
        return
    dry = '--dry-run' in sys.argv
    ups = load(UPLOADS, {})
    files = sorted(f for d in DEMOS for f in glob.glob(os.path.join(d, '*.replay')))
    new = [f for f in files if os.path.basename(f) not in ups]
    # a match that was quit before anyone scored has no result (overtime means a finished game can't end 0-0)
    empty = [f for f in new if (from_file(f) or {}).get('score') == [0, 0]]
    new = [f for f in new if f not in empty]
    print(f'{len(files)} replays on this PC, {len(new)} not uploaded yet')
    for f in empty: print('  skipping, abandoned at 0-0:', os.path.basename(f))
    if dry:
        for f in new: print('  would upload', os.path.basename(f))
        return
    k = key()
    for i, f in enumerate(new):
        try: rid, dup = upload(f, k)
        except QuotaError as e:
            print(f'  ballchasing: {e}\n  {len(new) - i} replay(s) left for next time; run this again tomorrow.')
            break
        ups[os.path.basename(f)] = rid
        save(UPLOADS, ups)
        print(f"  {'already on ballchasing' if dup else 'uploaded'}: {os.path.basename(f)} -> {rid}")
        time.sleep(2)
    rebuild(k)
    print('Next: node tools/update.js from the skibidi folder (or python check_games.py if Node is not installed), then commit and push.')


if __name__ == '__main__':
    main()
