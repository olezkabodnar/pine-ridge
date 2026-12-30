# Pine Ridge

A low-poly arcade racer for desktop browsers, with a solo time trial, a drift mode and online races for up to 8 players. Built with [three.js](https://threejs.org/) and TypeScript.

## Run it

```
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Starts the game and the online rooms, with live reload |
| `npm test` | Runs the unit tests |
| `npm run build` | Checks types, then builds the game to `dist/` and the server to `dist-server/` |
| `npm start` | Runs the built game and online rooms on port 3000, or `PORT` if set |

## Maps

| Map | What it is like |
|---|---|
| Pine Ridge | Forest hills with fast, flowing corners |
| Neon Harbor | Flat night city with sharp street corners |
| Frostpeak | Snowy mountain with hairpins and an ice tunnel. The road is slippery, so the car slides more |
| Volcano Bay | Toy track on an island: a loop, boost pads, jumps over sharks and lava, and lava bombs |

Choose a map at the bottom of the main menu. Online, the host chooses it for everyone. Best laps are saved for each map.

On Volcano Bay, the blue arrows speed the car up. Keep your speed in the loop: the climb slows the car down, and below about 50 km/h at the top it falls off. Take the jumps at about 130 km/h or more. A car that falls in comes back behind the gap, slowly. The volcano throws lava bombs on the road: a red mark shows where one will land, and a hit spins and damages the car. A shield blocks it. All values are in `src/config/stunts.ts`.

## Main menu

Choose what to play at the top: **Free ride** (the village of Babyntsi, alone), **Time trial** (alone, against the clock), **Drift** (for points, against bots and friends, or alone), **Race** (against bots and friends) or **Car Soccer**. The cars of everyone in your party stand on the starting grid behind the menu. **Garage** changes your car, and **Settings** has the graphics, the sound and the keys.

**Invite friends** in the party panel opens a room. Send the link, or the 4-letter code. The panel shows who is there and has a chat, which also works from the pause menu (Esc) during a race. The code is in `src/ui/Hub.ts`, `src/ui/Chat.ts` and `src/core/PartyLineUp.ts`.

## Free ride

Drive wherever you like in Babyntsi, a real village in the Kyiv region. The streets and their names, ponds, forest, bus stops and about 100 buildings are from [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, under the ODbL. The map is 4.2 by 4.4 km, at real size.

What the map does not have is made up: most houses, and all fences, poles and single trees. Roads are a little wider than the real ones, and the land is flat.

- Dirt roads are slower and looser than asphalt, and grass is slower still. Houses, fences, poles and trees stop the car, but do not damage it.
- A car that ends up in a pond comes back on the nearest road. **R** does the same at any time.
- **C** shows the whole village on the map.

The middle of the village, from the school to the village hall, the yellow shop on the corner of Zavodska Street, and the factory behind the pond are placed by hand from photos, in `src/village/centre.ts`. The fronts of the school and the village hall, and the exact place of the factory, are still guesses. Ivana Franka Street, with the bend at the bus stop, is in `src/village/franka.ts`.

The code is in `src/village/`, and the values are in `src/config/village.ts`. `scripts/pack-village.mjs` makes `src/village/babyntsi.json` from OpenStreetMap data; the query is at the top of the script.

## Drift

Slide around any map for points. Turn in, tap Space, and keep the throttle down: the car goes on sliding without the handbrake. Steer the other way or lift off to straighten it.

- Wider angles give more points per metre. Only new road counts, so circles on the spot give nothing.
- Drifts within 1.2 seconds of each other form a chain. The longer the chain, the higher its multiplier, up to ×5.
- The points are banked when the chain ends or you finish the lap. Hitting a rail, a lava bomb or the water loses the chain.

With bots, a run is 3 laps and the driver with the most points wins, not the fastest one. Choose how many bots there are and how good they are in the menu. When you finish, the bots still driving finish their laps at once. Bumping into another car does not lose the chain. With bots off, you can drive as many laps as you like.

In a room, the host can choose Drift for everyone. There are no item boxes, and places give championship points as in a race. Once the first car finishes, the others have 2 minutes; after that, the points they have banked count.

The best lap score is saved for each map. The bots are in `src/race/DriftContest.ts` and `src/race/DriftDriver.ts`, and their skill is in `src/config/bots.ts`. The scoring is in `src/race/DriftScore.ts`, and all values are in `src/config/drift.ts`.

## Car Soccer

Two teams of cars push a huge ball into each other's goal for 3 minutes. After a draw, the next goal wins. Each goal is shown again in slow motion; alone, press Space to skip it. Cars and the ball roll up the curved edge of the pitch onto the walls: keep your speed above 18 km/h or the car falls off, and press Space to jump off. Alone you play against a bot, and online the players split into a blue and an orange team.

| Key | Action |
|---|---|
| WASD or arrows | Drive |
| Space | Jump. Press again in the air to jump higher, or hold a direction to flip |
| Shift or N | Nitro. In the air it makes the car fly. Refill it on the yellow pads |
| E or Q | Handbrake |
| C | Camera follows the ball or the car |

The code is in `src/arena/`, and all values are in `src/config/arena.ts`. Each player's game simulates the ball; whoever touched it last has the right version and sends it to the others. The server keeps the clock and the score.

## Controls

| Key | Action |
|---|---|
| WASD or arrows | Drive |
| Space | Handbrake |
| Shift or N | Nitro. Refills slowly, or quickly while drifting |
| E, Q | Use the item in that slot (online races) |
| R | Restart (time trial and drift), or back to the road (free ride) |
| C | Big map (free ride) |
| Esc or P | Pause |
| M | Sound on or off |

### Phones and tablets

Open the game's address in the phone's browser. Buttons show up on the screen with the first touch, and go away when a driving key is pressed.

- Slide your left thumb on the pad to steer: further from the middle turns more. The right thumb has the gas, the brake, Drift and Nitro, and can slide from one to the next. Drift and Nitro keep the gas down too.
- Tap an item to use it, and the map to see the whole village. The arrow at the top brings the car back to the road in free ride.
- The game starts in full screen and sideways where the browser allows it. Safari on iPhone does not: turn the phone yourself, and add the page to the home screen to hide the browser's bars. It also works upright.
- Phones start with Low graphics. Choose more in the settings if it runs smoothly.

The code is in `src/input/Touch.ts`, and the phone layout is at the end of `src/ui/styles.css`.

## Graphics

Choose Low, Medium, High or Ultra in the settings or in the pause menu. It works right away, also during a race, and is saved in the browser. High is the normal look. The values are in `src/config/graphics.ts`.

| Preset | What changes |
|---|---|
| Low | Lower resolution, about half the trees and rocks, shadows only from cars and loose things, mirror refreshed less often |
| Medium | Lower resolution on very sharp screens, softer shadows, a quarter fewer trees and rocks |
| High | Everything |
| Ultra | Higher resolution than the screen, sharper shadows, mirror refreshed every frame |

## Online races

Choose **Invite friends** and share the link or the 4-letter code. The host picks the mode and the map, and starts the race. Races are 3 laps, and once the first car finishes the others have 60 seconds.

### Garage

**Garage** in the main menu changes your car's body, colour, wheels and spoiler. The first cars of the game are under the Legacy tab. Your choice is saved in the browser, and friends see it online. It only changes the looks: all cars drive the same. With the colour on Auto, your car gets the colour of your seat in the room. In Car Soccer, cars have the colour of their team.

### Bots

In a room, the host chooses how many bots join (up to 7, or off) and how good they are: easy, normal or hard. They race, use items, score points and play Car Soccer, where they are shared out over the teams. **Race** without a room starts at once against the bots you chose; friends can still join that room later. Real players always get a seat: a bot leaves when the room is full.

The host's game drives the bots, so they stop while the host's tab is hidden. If the host leaves, the next host's game takes over.

### Championship

Points carry over between the races and Car Soccer matches of a room. The host sets the length: 3, 5 or 10 rounds, or off. After the last round the winner is shown, and the next start begins a new championship.

- **Race:** 10, 8, 6, 5, 4, 3, 2, 1 points by finishing place. Cars that do not finish get none.
- **Car Soccer:** 8 points for a win, 3 for a loss, and 1 for each goal you score.

A round the host ends early does not count. Players who leave get their points back if they return with the same name.

### Item boxes

The host can turn these off before a race. Each map has 28 boxes, and a car can hold two items.

| Box | What it gives |
|---|---|
| Yellow | One item |
| Blue | Fills every empty slot. Next to the rail |
| Red | A strong item, but one in four blows up |

| Item | Effect |
|---|---|
| Nitro | Fills the nitro tank |
| Shield | For 8 seconds, blocks one hit, EMP or explosion and all damage from the rails |
| Oil slick | Dropped behind you. Cars that touch it spin |
| Rocket | Chases the car one place ahead, spins it and damages the rear |
| Triple rocket | Three rockets, fired one at a time |
| Mine | Dropped behind you. Spins and damages the car that hits it |
| EMP | Cars within 40 m lose their nitro and half their top speed for 3 seconds |
| Repair kit | Fixes all damage |
| Ghost | For 5 seconds you drive through cars, and items cannot hit you |

Cars further back get rockets and nitro more often. The leader never gets a rocket.

### Hosting

Friends must be able to reach your server. Any host that runs Node 20 or later and supports WebSockets will do:

- Build: `npm install --include=dev && npm run build`
- Start: `npm start`

Run a single instance: rooms are kept in memory, so they end when the server restarts and are not shared between instances. For friends on the same network, run the same two commands and give them `http://<your-ip>:3000`.

### How it works

- Each player's own game simulates their car and sends its state 20 times a second. The server only passes this on and runs the rooms.
- `RemoteCar` predicts where other cars are now, and blends out errors as updates arrive.
- When cars touch, each game moves only its own car.
- The server trusts the players' positions and times. That is fine among friends, but does not stop cheating.

## Damage and pit stops

Hitting a rail damages the front, rear, left or right of the car. Damage costs some speed, cornering or grip. Badly damaged cars smoke and lose parts.

To repair, drive through the blue box in the pit lane at 30 km/h or less. The lane is on the right, just after the start line. Restarting also repairs the car.

## Structure

```
public/           Static files. Empty for now
src/
  core/           Game loop, renderer, rear-view mirror, shared maths and geometry helpers
  physics/        Car handling, barrier collisions and damage
  vehicles/       Car model, dents, loose parts, smoke, skid marks, gears
  tracks/         Track centre line, road, terrain and scenery
  race/           Simulation step, countdown, lap timing, saved best lap
  input/          Keyboard
  camera/         Chase camera
  items/          Item boxes, oil, rockets and shields
  net/            Messages, room connection and other players' cars
  audio/          Generated engine, tyre and impact sounds
  village/        Free ride: the map of Babyntsi, driving in it, and how it is drawn
  ui/             Menus and in-race display
  config/         Car handling values and track layouts
server/           Online rooms, and the web server for the built game
tests/            Unit tests, including an autopilot that drives full laps
```

## Design rules

- The simulation runs in fixed steps of 1/120 s, so handling does not depend on frame rate.
- `physics/`, `race/Simulation.ts` and `race/TimeTrial.ts` contain no rendering, sound or input.
- A car is driven only through `Controls`, and `CarState` is plain data.

## Tuning

- **Handling:** `src/config/car.ts`. For more drift, lower `grip` or `handbrakeGrip`; for tighter corners, raise `maxLateralAccel`. Nitro strength, duration and refill times are there too.
- **Garage:** `src/config/garage.ts` lists the choices. The shapes of the Legacy cars are in `src/vehicles/bodies.ts`, wheels and spoilers in `src/vehicles/carParts.ts`. The new cars are models from Claude, stored in `src/vehicles/models/`; `scripts/pack-car.mjs` makes these files from a GLB.
- **Bots:** `src/config/bots.ts` sets what each level can do.
- **Championship:** `src/config/cup.ts` sets the points and lengths.
- **Damage:** `src/config/damage.ts` sets how hard a hit must be and how much performance it costs, when parts fall off and how fast the pits repair.
- **Items:** `src/config/items.ts` sets the rows of boxes, the odds, and how strong each item is.
- **Tracks:** `src/config/track.ts` sets each layout and how slippery it is. The tests check that corners are wide enough, slopes are gentle and sections do not overlap.
- **Looks:** `src/tracks/themes.ts` sets the sky, light and colours of each map.
