# Endless Skate

A 3D endless downhill skateboarding game that runs in the browser. There is no engine, no dependency, no asset file and no build step: plain ES modules, hand-written WebGL2 shaders, procedural geometry and synthesized sound.

## Run it

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

ES modules need a web server, so opening `index.html` straight from disk will not work. Any static host serves the repo root as is. Your browser needs WebGL2.

## Zones

The street is generated in 40 m chunks and loops through four zones, 720 m each, with light, sky and fog blending between them.

| Zone | What is there |
| --- | --- |
| Suburban Hills | Houses, lawns, driveways, picket fences, mailboxes, sprinklers, speed bumps, parked cars |
| Strip Mall District | Shops with awnings, parking lots, dumpsters, shopping carts, bus stops, loading-dock ramps |
| Downtown | Towers, neon, stair sets with handrails, barriers, cones, cabs, buses, steaming grates |
| Sunset Waterfront | Quarter-pipes, funboxes, ledges, palms, overpasses, a suspension bridge over the bay |

## Boards

| | Street Deck | Downhill Longboard |
| --- | --- | --- |
| Top speed | 72 km/h | 104 km/h |
| Pop and flips | High pop, fast flips and spins | Lower pop, slower flips |
| Steering | Quick and tight | Slow to turn in, deeper carve, longer slides |
| Grinds | Keeps its speed, locks on easily | Scrubs speed, needs a closer landing |
| Rider | Beanie and hoodie | Helmet with visor and race kit |

## Controls

| Key | Action |
| --- | --- |
| A D or Left Right | Steer and carve |
| W or Up | Push, then tuck at speed |
| S or Down | Power slide and brake |
| Space | Hold to crouch, release to ollie |
| J, L, K, I | Kickflip, heelflip, pop shuvit, 360 flip |
| Q, E | Spin in the air |
| U, O | Indy grab, melon grab |
| F or Shift | Hold for a manual, steer to balance |
| M, R, N, P | Switch board, restart, sound, pause |

To grind, land on a rail, ledge, handrail or curb. Hold W for a nosegrind or a direction for a boardslide.

On a phone, drag to steer, swipe up to ollie and swipe in the air for flips. There are buttons for the rest.

## Scoring

Tricks, grinds, manuals, close calls with cars and clean passes of pedestrians all add to a combo. Keep it going to raise the multiplier. It banks when the timer runs out. A bail loses the combo and your speed, and you are rolling again in under two seconds. The best score is kept in `localStorage`.

## Demo mode

- `?demo` lets the autopilot skate. It rolls the physics a few seconds ahead before committing to a line, jump or rail.
- `?demo&zone=suburbs|strip|downtown|waterfront` starts in a zone.
- `?demo&cycle` jumps to the next zone every 25 seconds.
- `?board=street|longboard` picks the board.

`window.__ES` exposes the live state, rider, zone, board, encounter and trick counters. `__ES.sim(seconds)` advances the game without drawing.
