# Moon Garage

One battered ship, one moving landing pad, and up to eight people in the
cockpit. Land within 90 seconds of launch. Align with the pad, level the ship, and
slow down before touchdown. If you crash, launch another flight.

## Play locally

Run with Vectrune 0.3.17:

```sh
vectrune moon_garage.rune
```

Open http://127.0.0.1:3000/, choose a mode, and create a room. Share the invite
link or its eight-character code, or join a listed room directly from the
title page. Listed rooms show the names of their seated pilots.
Turn off **List this room on the title screen** when creating a room
to keep it invite-only. Each room has its own crew and flight. For a
local network game, add `--host 0.0.0.0` and share the URL using the host
computer's LAN address. The room leader starts each flight with a shared
three-second countdown. Control rotation keeps the same leader. If the
leader leaves, the next occupied seat takes over.

## Crew names and room chat

Enter a display name before creating or joining a room, or use **Set name**
in the room. The browser remembers the last name on that browser. Crew names
appear beside seat numbers and on the shared controls. Players who leave the
field blank get a pilot tag.

Use **Room chat** to coordinate before or during a flight. Chat stays within
the room and keeps up to 40 recent messages in memory. Rooms, chat, and
leaderboard scores reset when the server restarts.

## Flight conditions

The leader can apply new conditions between flights. The drop height ranges
from 360 to 1,260 m. The camera follows the lander down to the pad, with an
altitude readout and a marker when the pad is below the screen.

- Flat runway leaves the full pad rail open. Ridges and Crater add raised
  slopes on either side and shorten the rail. Hitting a slope ends the flight.
- Weather can be Off, a steady Crosswind, or shifting Gusts. Both wind modes
  push and tilt the ship, and the wind indicator shows the current direction.


## Controls

| Hold | Quick Flight (1–4) | Full Crew (1–8) |
| --- | --- | --- |
| A or Left Arrow | Left jet | Left jet |
| D or Right Arrow | Right jet | Right jet |
| Space | Brake | Brake |
| S or Down Arrow | Slide pad | |
| W | | Emergency boost |
| J / L | | Move pad left / right |
| T | | Trim the ship level |
| G | | Hold landing gear down |

Quick Flight keeps four controls and the sliding pad. Full Crew adds
directional pad control, a fuel-hungry boost, trim, and landing gear. Hold the
gear down at touchdown in Full Crew.

The cockpit buttons also work with mouse or touch. A solo player gets every
control in the selected mode. With two Quick Flight players, the first gets
Left Jet and Brake, and the second gets Right Jet and Slide Pad. Full Crew
balances eight controls across the occupied seats. A full crew has one player
per control. Extra players spectate, and controls rotate between flights.

Use **Enable sound** to hear the game while spectating. Launching the flight
or using your first control also enables audio. Sound effects are synthesized
in the browser. The sound toggle also controls the title screen’s lunar music
and the darker track during countdown and flight.

## Landing scores

A successful landing earns 500 base points. The approach can earn up to
500 more, split as follows.

| Bonus | Maximum |
| --- | ---: |
| Fuel remaining | 200 |
| Low descent speed | 120 |
| Centered over the pad | 70 |
| Low sideways speed | 60 |
| Level ship | 50 |

Each bonus decreases as its reading approaches the landing limit. A successful
landing also earns 0.5 points per meter above the 360 m starting drop. Ridges
add 100 points, Crater adds 200, Crosswind adds 80, and Gusts add 160. The
solo maximum is 1,810. A successful landing adds 100 points for each
extra pilot who was seated at liftoff and at touchdown. A full Quick Flight
crew can score up to 2,110, and a Full Crew can score up to 2,510.

The title screen ranks successful landings separately for Quick Flight and
Full Crew. Each entry shows the conditions and the credited pilots, using
the display names they had at touchdown. Joining after liftoff or spectating
earns no crew credit. A landing with no credited pilot stays off the board.
Crashes score zero. The leaderboard lasts for the life of the Vectrune process.

## Smoke test

With Node.js 22 or newer and Vectrune installed, run from the repo root:

```sh
node scripts/smoke.mjs
```

Set `VECTRUNE_BIN` to test a specific executable. The test starts its own
server, tests simultaneous flights in separate rooms, and lands in both Quick
Flight and Full Crew. It also checks leader permissions and handoff, the
countdown, touchdown bounce, score reporting, reassignments, and spectators.
It also verifies room-only chat, renaming, leader-only settings, wind force,
rail limits, and a scored 600 m landing over ridged terrain.

## Host behind a reverse proxy

Package `moon_garage.rune`, `assets/`, and `LICENSE.txt` together and run:

```sh
vectrune moon_garage.rune --host 0.0.0.0 --port 3000
```

Keep a single replica behind the proxy. Vectrune runs the simulation and
rooms in process memory. It uses browser input messages to wake the simulation
and its own clock to advance the flight. Rooms expire after about five minutes
of inactivity. A connected crew keeps the room alive. Restarting the process clears all rooms.

Use an HTTPS entry point and preserve WebSocket upgrades. If the public path
is `/team/dev/moon-garage/`, redirect the bare path to the trailing-slash form
and strip the prefix when proxying. The page and assets resolve relative to
that path, and `/team/dev/moon-garage/ws` reaches `/ws` on the Rune process.
Route the relative `scores` request to `/scores` on the same process.
Use `/healthz` on the upstream process for health checks. Use the hosting
environment's access controls to limit who can reach the game.

The title page and room invites include Open Graph metadata for chat previews.
When packaging for a hosted URL, set the canonical URL and `og:url` in
`assets/index.html` to the HTTPS game root, including its trailing slash, and
set `og:image` to the HTTPS URL for `share-card.jpg` under that root.
The preview service needs access to both the page and image.

## License

The [Vectrune Games Source-Available License](LICENSE.txt) applies to this
game. Keep the license with any authorized copies or builds.
