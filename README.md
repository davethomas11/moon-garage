# Multiplayer Worm

Two or more players share a board in their browsers. Move with the arrow keys
and collect food to grow and score. Vectrune serves the page and handles joins,
moves, scoring, and disconnects over a WebSocket.

## Run locally

From this repository, with Vectrune 0.3.17 installed:

```sh
vectrune worm_game.rune
```

Open `http://127.0.0.1:3000/` in two tabs to try multiplayer. Move in one tab
and watch the other tab update. The game starts fresh whenever the process
restarts.

## Run behind a reverse proxy

Package `worm_game.rune`, `worm_colors.json`, `assets/`, and `LICENSE.txt` together. Start one
Vectrune instance with `vectrune worm_game.rune --host 0.0.0.0 --port 3000` on the
private network behind the proxy. The instance serves the page at `/`, the
WebSocket at `/ws`, and a health check at `/healthz`.

Use an HTTPS entry point. For example, if players visit `/team/dev/worm/`, strip
that prefix at the proxy so `/team/dev/worm/` reaches `/` and
`/team/dev/worm/ws` reaches `/ws`. Preserve WebSocket upgrades and redirect the
bare `/team/dev/worm` path to its trailing-slash form. The browser uses the page
path to find the socket and switches to `wss://` on HTTPS.

Keep the game on a single replica. A restart clears scores, and separate
replicas each have their own board and connections. This example has one shared
room. Use the hosting environment's access controls to limit who can join.

## License

The [Vectrune Games Source-Available License](LICENSE.txt) applies to this
example. Keep the license with any authorized copies or builds.
