# Moon Garage

One battered ship, one moving landing pad, and up to four people in the
cockpit. Land within 75 seconds. Align with the pad, level the ship, and
slow down before touchdown. If you crash, launch another flight.

## Play locally

Run with Vectrune 0.3.17:

```sh
vectrune moon_garage.rune
```

Open http://127.0.0.1:3000/ and create a room. Share the invite link or its
eight-character code. For a local network game, add `--host 0.0.0.0` and share the URL using
the host computer's LAN address.

| Hold | Control |
| --- | --- |
| A or Left Arrow | Left jet |
| D or Right Arrow | Right jet |
| Space | Brake |
| S or Down Arrow | Slide pad, then release to stop it |

The cockpit buttons also work with mouse or touch. A solo player gets all
four controls. With two players, the first gets Left Jet and Brake, and the
second gets Right Jet and Slide Pad. With three players, the first gets Left
Jet and Slide Pad, the second gets Right Jet, and the third gets Brake.
With four players, each gets one control. Additional connections spectate
until a seat opens. Controls rotate between flights.

Use **Enable sound** to hear the game while spectating. Launching the flight
or using your first control also enables audio. Sound effects are synthesized
in the browser, with a mute toggle in the header.

## Smoke test

With Node.js 22 or newer and Vectrune installed, run from the repo root:

```sh
node scripts/smoke.mjs
```

Set `VECTRUNE_BIN` to test a specific executable. The test starts its own
server and checks that simultaneous flights stay isolated, solo through four-player controls, spectating, reassigning
controls on disconnect, a shared crash, and a successful two-player landing.

## Host behind a reverse proxy

Package `moon_garage.rune`, `assets/`, and `LICENSE.txt` together and run:

```sh
vectrune moon_garage.rune --host 0.0.0.0 --port 3000
```

Keep a single replica behind the proxy. Vectrune runs the simulation and
rooms in process memory. It uses browser input messages to wake the simulation
and its own clock to advance the flight. Rooms expire after about 30 minutes of inactivity. Restarting the process clears all rooms.

Use an HTTPS entry point and preserve WebSocket upgrades. If the public path
is `/team/dev/moon-garage/`, redirect the bare path to the trailing-slash form
and strip the prefix when proxying. The page and assets resolve relative to
that path, and `/team/dev/moon-garage/ws` reaches `/ws` on the Rune process.
Use `/healthz` on the upstream process for health checks. Use the hosting environment's access controls to limit who can reach the game.

## License

The [Vectrune Games Source-Available License](LICENSE.txt) applies to this
game. Keep the license with any authorized copies or builds.
