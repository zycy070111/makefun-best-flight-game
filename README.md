# makefun-best-flight-game
[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/zycy070111/makefun-best-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/zycy070111/makefun-best-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Aurora Courier — sky rings over Kestrel Bay.** A dusk mail run in a little cream-and-teal courier plane: thread eight gold sky rings around a procedural island — patchwork fields, pine slopes, a snow-capped peak, a harbour village, a lighthouse sweeping its beam — then bring her home onto runway 36 before dark.

The flight model has real ingredients under the arcade feel: throttle and pitch trade speed for height, banked turns tighten with airspeed, slow flight stalls with a shake and a warning, and flaps, gear drag, ground effect and a sink-rate alarm all matter on final. Rings score by how close to dead centre you pass (400–1000 each); the landing is judged on touchdown speed, sink rate, alignment and time, and arriving too fast, too hard, sideways or in the bay ends the run. Touch-and-go before finishing the course bounces you back into the circuit.

Two cameras (chase and cockpit, `C`), a lit instrument panel — attitude indicator, airspeed, altimeter, heading — plus compass, speed and altitude tapes, a pitch ladder, target marker and throttle/flap/gear lamps, so altitude, speed and heading are always on the HUD. Mouse steers; `W`/`S` pitch, `A`/`D` bank, `Q`/`E` rudder, `Shift`/`Ctrl` throttle, `F` flaps, `G` gear, `Space` brake, `P` pause, `M` sound, `R` restart. Title, pause and win/crash debrief screens, synthesized WebAudio engine and chimes, and not one image or audio asset — the island, plane and sky are all drawn in code. Pure static files under `game/`, no build step, no network.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
MAKEFUN_OUTPUT_DIR=/tmp/mf-out-flight node main.ts   # hand the game in (copies game/ + screenshots/, writes dossier.json)
```

Source is split by concern: `game/src/world.js` (the island, runway and ring course), `game/src/flight.js` (flight model and scoring, no DOM), `game/src/render.js` (software-3D terrain, plane, cockpit and HUD), `game/src/main.js` (input, loop, screens), `game/src/audio.js` (synthesized sound), plus `game/index.html` and `game/styles.css`. Screenshots in `screenshots/` are real browser renders of the game (staged through the flight model via `?shot=cover|ring|runway|cockpit`).

<sub>Entered on [make.fun](https://make.fun/?ref=6syxhnzg&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
