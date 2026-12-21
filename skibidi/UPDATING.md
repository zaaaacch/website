# Updating skibidi.stats

Every page (leaderboards, matches, brackets, player pages, badges, game breakdowns) is computed in the browser from **games.json**. To add games, change only games.json, and every list, box and total picks them up. `tools/regression.html` fails if a counted game is missing from any list. Never hand-edit numbers in app.js or index.html.

Live at https://zachbeattie.com/skibidi/, served by GitHub Pages from the `skibidi/` folder of the github.com/zaaaacch/website repo (branch main).

## Steps
1. `git pull` in the website repo. `skibidi/games.json` there is the source of truth.
2. Append a new session to `sessions` (newest last). Don't edit old sessions unless a score is being corrected.
3. Run `python check_games.py games.json` from `skibidi/`. Fix every ERROR; look at every WARN (a WARN about two similar names is almost always a typo).
4. Commit and push only `skibidi/games.json`. Pages redeploys in a minute or two; friends just refresh.
5. If app.js, stats.js or index.html change, bump the `?v=` number on their script tags in index.html so browsers load the new code.

## Session shape
```json
{
  "id": "2026-12-27-pickleball-01",        // date-sport-NN, unique
  "date": "2026-12-27",
  "sport": "pickleball",                    // pickleball | basketball | rocketleague
  "format": "Doubles round robin and playoffs",
  "teams": [["Jack","Liam"], ["Ian","Dylan"]],   // default teams for games that don't list their own
  "games": [ ... ],
  "round_robin": [ {"seed":1,"team":["Jack","Liam"],"wins":4,"losses":0,"differential":23} ],  // optional
  "champions": ["Jack","Liam"],             // optional, must match the final's winner
  "runners_up": ["Ian","Dylan"]             // optional, else taken from the final
}
```

## Game shape
```json
{ "game": 1, "stage": "round robin", "teams": [["A","B"],["C","D"]], "winner": 1, "score": [11, 6],
  "status": "played", "include_in_scoring": true }
```
- `game` numbers are unique within a session; winner is 1 or 2 (1-based).
- `stage`: round robin | play-in | semifinal | final | scrimmage | pickup. Play-in, semifinal and final feed the bracket.
- `status`: played | forfeit | skipped. Forfeits and skipped games never count.
- Scrimmages and pickup games: `"include_in_scoring": false, "counts_for_individual_stats": true` (count for players, not the round robin table).
- Outsiders: name them "Unknown opponent 1", "Unknown opponent 2". They never appear as players.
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
2. `python tools/ballchasing_sync.py` uploads new replays to ballchasing.com (unlisted), pulls each player's stats and rebuilds the Rocket League sessions in games.json. Games played before 6am Eastern count toward the previous night.
3. New gamertag? Add it to tools/rl_players.json (gamertag -> name) and run the script again; it rebuilds from the local cache without re-uploading.
4. `python check_games.py`, then commit games.json, tools/rl_players.json and tools/ballchasing_uploads.json and push.

The key lives in %USERPROFILE%\.ballchasing_key (set it with `python tools/ballchasing_sync.py setkey`). Never commit it. tools/cache/ is gitignored.

## Ratings, records, awards, streaks and recaps

All of these are worked out in `insights.js` from games.json every time the page loads, so there is nothing to update by hand. Log the games as usual and they update themselves.

- Ratings are Elo, one ladder per sport. Everyone starts at 1000 and K is 32, with bigger wins counting a bit more. To tune them, change `START` or `K` at the top of insights.js.
- Awards need at least 40% as many games as whoever played the most (`MIN_AWARD_SHARE`).
- "On this day" shows up on the Records page only when an earlier year has a session on today's date.
