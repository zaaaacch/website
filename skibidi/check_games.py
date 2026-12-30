"""Checks games.json before it goes live.

Run:  python check_games.py [path/to/games.json]
Prints ERROR lines (must fix) and WARN lines (look twice). Exit code 1 if any ERROR.
"""
import json, sys, difflib
from collections import Counter, defaultdict

SPORTS = {"pickleball", "basketball", "rocketleague"}
PLAYOFF = {"play-in", "quarterfinal", "semifinal", "final"}
# One format for every game, whatever the sport and wherever it came from. tools/add.js and
# tools/ballchasing_sync.py write it; anything missing or misspelled is an error.
CORE = ["game", "stage", "teams", "winner", "score", "status", "include_in_scoring"]
STAGES = PLAYOFF | {"", "round robin", "scrimmage", "pickup"}
ANY = set(CORE) | {"note", "format", "title", "score_source", "counts_for_individual_stats", "counts_for_standings", "history_only",
                   "play_order", "seeds", "qualifier_game", "qualifier_games", "external_opponents", "source"}
EXTRA = {
    "pickleball": set(),
    "basketball": {"players", "events", "point_values", "misses_tracked", "team_names", "overall_score", "overall_score_source", "largest_leads", "lead_changes"},
    "rocketleague": {"players", "overtime", "overtime_s", "clock_s", "duration_s", "map", "ballchasing_id", "link", "played_at"},
}
errors, warns = [], []
err = lambda m: errors.append(m)
warn = lambda m: warns.append(m)

path = sys.argv[1] if len(sys.argv) > 1 else "games.json"
log = json.load(open(path, encoding="utf-8"))
sessions = log.get("sessions", [])

ids = Counter(s.get("id") for s in sessions)
for i, n in ids.items():
    if n > 1: err(f"session id {i} used {n} times")

names = Counter()
for s in sessions:
    for g in s.get("games", []):
        for t in (g.get("teams") or s.get("teams") or []):
            for n in t:
                if not n.lower().startswith("unknown"): names[n] += 1

# names that look like typos of each other (Jaden / Jadon, ryker / Ryker)
pool = sorted(names)
for a in pool:
    for b in pool:
        if a < b and (a.lower() == b.lower() or difflib.SequenceMatcher(None, a.lower(), b.lower()).ratio() >= 0.8):
            warn(f"names '{a}' ({names[a]} games) and '{b}' ({names[b]} games) look alike: same person?")

for s in sessions:
    sid = s.get("id", "?")
    where = lambda g: f"{sid} game {g.get('game')}"
    if s.get("sport") not in SPORTS: err(f"{sid}: unknown sport '{s.get('sport')}' (use {', '.join(sorted(SPORTS))})")
    if not s.get("date") or len(s["date"]) != 10: err(f"{sid}: date should look like 2026-12-20")
    nums = Counter(g.get("game") for g in s.get("games", []))
    for k, n in nums.items():
        if n > 1: err(f"{sid}: game number {k} used {n} times")
    rr = defaultdict(lambda: [0, 0, 0])
    for g in s.get("games", []):
        gone = [k for k in CORE if k not in g]
        if gone: err(f"{where(g)}: missing {', '.join(gone)}")
        odd = sorted(set(g) - ANY - EXTRA.get(s.get("sport"), set()))
        if odd: err(f"{where(g)}: unknown field {', '.join(odd)} (see Game shape in UPDATING.md)")
        if g.get("stage", "") not in STAGES: err(f"{where(g)}: unknown stage '{g.get('stage')}'")
        teams = g.get("teams") or s.get("teams")
        status = g.get("status", "played")
        if not teams or len(teams) != 2: err(f"{where(g)}: needs exactly two teams"); continue
        if g.get("history_only") and (g.get("include_in_scoring", True) or g.get("counts_for_individual_stats")): err(f"{where(g)}: a history_only game needs include_in_scoring false")
        dup = [n for n, c in Counter(teams[0] + teams[1]).items() if c > 1]
        if dup: err(f"{where(g)}: {', '.join(dup)} on both teams")
        if status == "played":
            sc, w = g.get("score"), g.get("winner")
            if w not in (1, 2): err(f"{where(g)}: winner must be 1 or 2")
            elif not sc or len(sc) != 2: err(f"{where(g)}: score must be two numbers")
            elif sc[w - 1] <= sc[2 - w]: err(f"{where(g)}: winner {w} doesn't have the higher score {sc}")
        elif status not in ("forfeit", "skipped"):
            err(f"{where(g)}: status '{status}' should be played, forfeit or skipped")
        if status == "played" and g.get("stage") == "round robin" and g.get("counts_for_standings", True) and g.get("include_in_scoring", True):
            for i in (0, 1):
                k = tuple(sorted(teams[i]))
                rr[k][0 if g["winner"] == i + 1 else 1] += 1
                rr[k][2] += g["score"][i] - g["score"][1 - i]
        if s.get("sport") == "rocketleague" and status == "played" and g.get("players"):
            box = g["players"]
            for i in (0, 1):
                gl = sum((box.get(n) or {}).get("goals", 0) for n in teams[i])
                if gl != g["score"][i]: warn(f"{where(g)}: team {i + 1} players' goals add to {gl}, score says {g['score'][i]} (someone who left may have scored)")
            for n in teams[0] + teams[1]:
                if n not in box: err(f"{where(g)}: no stats line for {n}")
            if sum(1 for b in box.values() if b.get("mvp")) > 1: err(f"{where(g)}: more than one MVP")
        if s.get("sport") == "basketball" and status == "played" and not g.get("history_only") and not g.get("players") and g.get("overall_score"):
            o = g["overall_score"]
            if len(o) != 2 or o[g["winner"] - 1] <= o[2 - g["winner"]]: err(f"{where(g)}: overall_score {o} doesn't match winner {g['winner']}")
        elif s.get("sport") == "basketball" and status == "played" and not g.get("history_only"):
            box = g.get("players") or {}
            for n in teams[0] + teams[1]:
                if box and n not in box: warn(f"{where(g)}: no box score line for {n}")
            for n in box:
                if n not in teams[0] + teams[1]: err(f"{where(g)}: box score has {n}, who isn't on either team")
            for i in (0, 1):
                pts = sum((box.get(n) or {}).get("points", 0) for n in teams[i])
                if box and pts != g["score"][i]: err(f"{where(g)}: team {i + 1} players' points add to {pts}, score says {g['score'][i]}")
            for n, b in box.items():
                if "fga" in b:
                    if b["one_made"] + 2 * b["two_made"] != b["points"]: err(f"{where(g)}: {n}'s 1s and 2s don't add up to {b['points']} points")
                    if b["one_made"] + b["two_made"] != b["fgm"] or b["one_attempted"] + b["two_attempted"] != b["fga"]: err(f"{where(g)}: {n}'s makes/attempts don't add up")
            pv = g.get("point_values", [1, 2])
            if pv not in ([1, 2], [2, 3]): err(f"{where(g)}: point_values should be [1, 2] or [2, 3]")
            if pv == [2, 3]:
                for n in teams[0] + teams[1]:
                    b = box.get(n) or {}
                    if "made_2" not in b or "made_3" not in b: err(f"{where(g)}: {n} needs made_2 and made_3")
                    elif 2 * b["made_2"] + 3 * b["made_3"] != b.get("points"): err(f"{where(g)}: {n}'s 2s and 3s don't add up to {b.get('points')} points")
                if not g.get("events"): err(f"{where(g)}: a 2s and 3s game needs its baskets in events")
            ev = g.get("events") or []
            for e in ev:
                if e.get("value") not in pv: err(f"{where(g)} shot {e.get('shot')}: value {e.get('value')} should be one of {pv}")
                if g.get("misses_tracked") is False and not e.get("made"): err(f"{where(g)} shot {e.get('shot')}: a miss in a game marked misses_tracked false")
            prev = [0, 0]
            for e in ev:
                t = e.get("team")
                if t not in (1, 2) or e.get("player") not in teams[t - 1]: err(f"{where(g)} shot {e.get('shot')}: {e.get('player')} isn't on team {t}"); continue
                want = prev[:]
                if e.get("made"): want[t - 1] += e.get("value", 0)
                if e.get("score_after") != want: err(f"{where(g)} shot {e.get('shot')}: score_after {e.get('score_after')} should be {want}"); break
                prev = want
            for n, b in box.items():
                made = sum(e.get("value", 0) for e in ev if e.get("made") and e.get("player") == n)
                if ev and made != b.get("points"): err(f"{where(g)}: {n}'s shots add up to {made}, box score says {b.get('points')}")
                if ev and "fga" in b and b["fga"] != sum(1 for e in ev if e.get("player") == n): err(f"{where(g)}: {n}'s shots don't match {b['fga']} attempts")
            if ev and prev != g["score"]: err(f"{where(g)}: shot log ends {prev} but final score is {g['score']}")
    for r in s.get("round_robin", []):
        k = tuple(sorted(r["team"]))
        if k in rr and (rr[k][0], rr[k][1]) != (r["wins"], r["losses"]):
            err(f"{sid}: round robin table says {'/'.join(k)} went {r['wins']}-{r['losses']}, games say {rr[k][0]}-{rr[k][1]}")
        if k in rr and "differential" in r and rr[k][2] != r["differential"]:
            err(f"{sid}: round robin diff for {'/'.join(k)} is {r['differential']}, games say {rr[k][2]:+d}")
    fin = [g for g in s.get("games", []) if g.get("stage") == "final" and g.get("winner")]
    if fin and s.get("champions"):
        t = fin[-1].get("teams") or s["teams"]
        if sorted(t[fin[-1]["winner"] - 1]) != sorted(s["champions"]): err(f"{sid}: champions {s['champions']} didn't win the final")

for m in errors: print("ERROR", m)
for m in warns: print("WARN ", m)
print(f"\n{len(sessions)} sessions, {sum(len(s.get('games', [])) for s in sessions)} games, {len(names)} players: {len(errors)} errors, {len(warns)} warnings")
sys.exit(1 if errors else 0)
