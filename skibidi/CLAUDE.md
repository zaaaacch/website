# skibidi.stats

Read UPDATING.md before adding games or changing the site. In short:

- `games.json` is the only place games are logged. Never hand-edit a stat, record or list.
- Fantasy football lives in `fantasy.json` and `fantasy/`. League managers outside the crew are `guests`: shown by first name, never given a player page. No last names in this repo.
- Add pickleball and basketball with `node tools/add.js recap.txt`, and Rocket League with `tools/ballchasing_sync.py`. Never type a game into games.json by hand.
- Run `node tools/update.js` before every push. Push only when it says READY, and check its "What changed" list against the recap.
- Friends mostly use phones. Look at any design change at 360 to 390 px wide.
