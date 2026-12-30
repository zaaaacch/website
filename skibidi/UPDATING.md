# Updating skibidi.stats

Every page (leaderboards, matches, brackets, player pages, badges, game breakdowns) is computed in the browser from **games.json**. To add games, change only games.json, and every list, box and total picks them up. `tools/regression.html` fails if a counted game is missing from any list. Never hand-edit numbers in app.js or index.html.

Live at https://zachbeattie.com/skibidi/, served by GitHub Pages from the `skibidi/` folder of the github.com/zaaaacch/website repo (branch main).

## Steps
Run these from the `skibidi/` folder, with Node and Python installed.

1. `git pull`. `games.json` is the source of truth.
2. Add the games:
   - **Pickleball and basketball:** write the recap to a text file outside the repo and run `node tools/add.js recap.txt`. The format is at the top of `tools/add.js`, and it covers shot logs, 2s and 3s, and final scores only. It refuses misspelled names and shots that don't add up to the score. Add `--dry-run` to look first, `--append` for more games in a session that is already logged, and `--new Sam` for a first-time player.
   - **Rocket League:** `python tools/ballchasing_sync.py` on zach's PC (see below).
   - **Basketball from the Hoops scorebook (the phone tracker):** `node tools/tracker_recap.js DUMP ID` turns a tracker game into that same recap format, ready for `add.js`.

   Don't type games into games.json by hand: the tools write one format, and `check_games.py` rejects anything else. The shapes below are for reference and for fixing a score.
3. `node tools/update.js`. It checks the data, refreshes the cache tags in index.html, opens every page at phone size, and prints what changed: new games, standings, records, awards, champions and the top of each Latest games box. Read that list against the recap. If a record should have moved and isn't there, something was logged wrong.
4. When it says READY, commit `games.json` (and `index.html` if the cache tags changed) and push. Pages redeploys in a minute or two.

Without Node, run `python check_games.py games.json` and open `tools/regression.html` from a local server. If a .js file changed, change its `?v=` tag in index.html too.

Nothing on the site is updated by hand. Records, awards, champions, runners-up, round robin tables, ratings, streaks, recaps, badges and Latest games all come from the games. Don't edit old sessions unless a score is being corrected.

## Session shape
```json
{
  "id": "2026-12-27-pickleball-01",        // date-sport-NN, unique
  "date": "2026-12-27",
  "sport": "pickleball",                    // pickleball | basketball | rocketleague
  "format": "Doubles round robin and playoffs",
  "teams": [["Jack","Liam"], ["Ian","Dylan"]],   // default teams for games that don't list their own
  "games": [ ... ],
  // round_robin, champions and runners_up are optional: leave them out and the site works them out
  // from the games. Only write them to override that, for example seeds that broke a tie differently.
  "round_robin": [ {"seed":1,"team":["Jack","Liam"],"wins":4,"losses":0,"differential":23} ],
  "champions": ["Jack","Liam"],
  "runners_up": ["Ian","Dylan"]
}
```

## Game shape
```json
{ "game": 1, "stage": "round robin", "teams": [["A","B"],["C","D"]], "winner": 1, "score": [11, 6],
  "status": "played", "include_in_scoring": true }
```
- Every game in every sport has all seven of these fields: `game`, `stage` ("" for none), `teams`, `winner`, `score`, `status`, `include_in_scoring`. `check_games.py` fails if one is missing, or if a game has a field it doesn't know. A new kind of field gets added to its list there and described here.
- `game` numbers are unique within a session; winner is 1 or 2 (1-based).
- `stage`: round robin | play-in | semifinal | final | scrimmage | pickup. Play-in, semifinal and final feed the bracket.
- `status`: played | forfeit | skipped. Forfeits and skipped games never count.
- Scrimmages and pickup games: `"include_in_scoring": false, "counts_for_individual_stats": true` (count for players, not the round robin table).
- Outsiders: name them "Unknown opponent 1", "Unknown opponent 2". They never appear as players, and the site shows them as "2 unknown players".
- `note` and `format` are shown on the site, so write them for the players: short, and no logging instructions.
- Guests: add a first name to `guests` at the top of games.json to show them in a game without a player page, rating or ranking. Remove the name to give them a page.
- A round robin game that doubled as the play-in: keep stage "round robin" and put "play-in" in its `note`.
- A score worked out rather than recorded: say so in `score_source` (any text containing "inferred") and the site labels it "Score estimated".

## Basketball extras
- `players`: `{ "Name": {"points", "fgm", "fga", "one_made", "one_attempted", "two_made", "two_attempted"} }`. Points must add up to the team score.
- `events` (optional shot log, in order): `{"shot", "player", "team" (1|2), "value" (1|2), "made", "score_after": [a, b]}`. With events, the game gets the score-flow chart, runs, lead changes and largest leads. Without them, just the box score.
- **Scored in 2s and 3s?** Log the real score, set `"point_values": [2, 3]` on the game, and give each player `{"points", "made_2", "made_3"}`. The game's own page shows the real score. Every overall stat (points per game, records, ratings) counts a 2 as 1 and a 3 as 2.
- **Only makes logged?** Set `"misses_tracked": false` and put just the made baskets in `events`. The game is left out of FG % and shot awards.
- **Final score only, but it should count?** Leave out `players` and `events`. It counts toward records, ratings and streaks, not points or shooting. If it was scored in 2s and 3s, set `point_values` and add `overall_score`, an estimate of the score in 1s and 2s (about 54% of the real score).
- **Final score only, for the history?** Set `"history_only": true` and `"include_in_scoring": false`. It shows in Matches with a game page, and nothing else changes.
- `team_names` (optional): `["Dream Team", "Team Cooper"]`, used on the game page instead of Blue and Orange.

## Rocket League
Same session/game shape with sport "rocketleague"; score = goals. The leaderboard tab, player cards and Matches list switch on by themselves once the first Rocket League game is in games.json.

## Rocket League (automatic, from replays)

1. Play private matches. Rocket League saves replays to Documents\My Games\Rocket League\TAGame\DemosEpic (or Demos).
2. `python tools/ballchasing_sync.py` uploads new replays to ballchasing.com (unlisted), pulls each player's stats and rebuilds the Rocket League sessions in games.json. Games played before 6am Eastern count toward the previous night. Each run rebuilds every session marked `"source": "ballchasing"`, so a game with no replay has to go in its own session without that `source`.
3. New gamertag? Add it to tools/rl_players.json (gamertag -> name) and run the script again; it rebuilds from the local cache without re-uploading.
   - Replays saved late, from match history, carry UTC time instead of Eastern, so they sort into the wrong place. Set `played_at` for them in tools/rl_overrides.json, on the same clock as the other games that night, and run the script again. Matches abandoned at 0-0 are skipped.
4. `node tools/update.js`, then commit games.json, tools/rl_players.json, tools/rl_overrides.json and tools/ballchasing_uploads.json and push.

The key lives in %USERPROFILE%\.ballchasing_key (set it with `python tools/ballchasing_sync.py setkey`). Never commit it. tools/cache/ is gitignored.

## Fantasy football

Fantasy is the fourth sport on the site: a tab on Standings, a filter on Matches, a card on player pages, a sport in Rivals and Records, plus a page per season and per matchup. It has its own files and never touches games.json:

- `fantasy.json`: every season and every matchup. `fantasy/YEAR.json`: that year's drafts and weekly lineups, loaded only when a page needs them.
- `fantasy.js` works out standings, luck, ratings, records and awards from the matchups. `fantasy-views.js` draws the pages.

**From a league export:** `python tools/build_fantasy.py EXPORT_FOLDER MANAGERS_FILE` rewrites the data files, then run `node tools/update.js`. The managers file says who is who. It has full names in it, so it lives in the Skibidi Stats project files (`fantasy/managers.json`), never in this repo.

**2026 comes from ESPN:** the league is private, so it is read through zach's signed-in Chrome. The reader, the converter and the export they feed are in the project files under `fantasy/espn-2026/`. Add the new week's matchups and rounds to `matchups.csv`, run the converter, then `build_fantasy.py` as above. A week added by hand below has no lineups, and the next build overwrites it.

**A week by hand:** add one line per matchup to `games` in fantasy.json:
`{"season":2026,"week":16,"round":"Semifinal","teams":["Ryker","Clay"],"score":[120.5,101.32]}`
- `round`: Regular season | First round | Semifinal | Championship | 3rd place game | Consolation | Placement game. The Championship game crowns the champion by itself.
- No score, just a winner? Leave out `score` and set `"winner"` to 1 or 2.
- When a season ends, give each team its `finish` (final place) in `seasons`.

Rules:
- Managers who aren't in the crew are listed in `guests` at the top of fantasy.json. They show by first name and count in ratings, standings and matchups, but get no page, leaderboard spot, record or award. First names only: no last names in this repo.
- A record means the regular season. Ratings, streaks and head-to-heads include the postseason.
- Fantasy counts in everything labelled overall or all sports: records, streaks, head-to-heads, rivalries, titles, Iron Man and the Matches list. Those include the fantasy postseason. The closest and biggest-win lists on Matches keep fantasy separate, because its margins are on a different scale.

## Ratings, records, awards, streaks and recaps

All of these are worked out in `insights.js` from games.json every time the page loads, so there is nothing to update by hand. Log the games as usual and they update themselves.

- Ratings are Elo, one ladder per sport. Everyone starts at 1000 and K is 32, with bigger wins counting a bit more. To tune them, change `START` or `K` at the top of insights.js.
- Awards need at least 40% as many games as whoever played the most (`MIN_AWARD_SHARE`).
- "On this day" shows up on the Records page only when an earlier year has a session on today's date.
