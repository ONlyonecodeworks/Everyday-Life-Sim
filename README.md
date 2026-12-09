# Everyday Life Sim

A small living-planet simulation in Three.js. You watch a planet of eight regions,
each with its own residents, food, water and weather. Zoom into a region and the
settlement appears: people walking between homes and the food and water they
need, with birds overhead and the island's land under them.

It is a zero-build web app. There is no bundler, no npm and no build step. The
game is plain HTML, CSS and ES modules, and Three.js is vendored under
`vendor/three/`.

## Running it

Serve the folder as static files, or open it through the app's preview. The entry
point is `index.html`, which loads `src/main.js`.

## Controls

The same game is played with touch, mouse and keyboard.

| Action | Touch / mouse | Keys |
| --- | --- | --- |
| Pause or resume | Pause button | Space or P |
| Change speed | Speed button | T |
| Reset the world | Reset button | R |
| Edit or Observer mode | Mode button | M (Escape leaves Edit) |
| Select a region | Tap or click a marker | 1–8 |
| Visit a random populated region | Shuffle button | V |
| Zoom in and out | Pinch, wheel, + / − buttons | + / − |
| Orbit the planet | Drag | WASD or arrow keys |
| Urgent need markers (close view) | Map-pin button | U |
| Follow the open resident (close view) | Crosshair button | G |
| Next resident (close view) | Tap or click a resident | F |
| Move through a household (close view) | Household buttons | [ and ] |
| Population and supplies history | Activity button | C |
| Regions table | Table button | B |
| Saved worlds | Save button | Ctrl/Cmd+S, Ctrl/Cmd+O |
| Notices feed | Bell button | N |

Dragging, scrolling or pinching while following a resident releases the follow.

## What is simulated

- **Planet.** Eight regions with stable latitude and longitude, a climate belt for
  each (equatorial, subtropical, temperate, polar), and a seasonal swing that is
  stronger toward the poles. The southern hemisphere runs half a year behind.
- **Regions.** Each advances once per simulated day: its supplies grow with its
  climate and are eaten by its residents, and its population grows or shrinks.
- **Weather.** Storms, heatwaves and cold snaps form, drift across the planet and
  affect only the regions they pass over. The notice feed announces them. The
  regional card forecasts two days ahead using the same rules the simulation runs.
- **Residents.** Each resident has an age, a household, a role (farmer or
  gatherer) and needs for food, water and shelter. Shortages cost health, and a
  resident who stays critical can die. The profile shows needs, activity, household
  ties and a chart of the last simulated day.
- **Island.** The close view is a small island: raise and lower land, paint grass,
  forest and water, and place or remove food and water sources. Residents and
  habitats update when the land changes.
- **Saves.** Named worlds are kept in the browser's local storage, with the terrain,
  residents, sources, history and camera.

## Code layout

- `index.html` – the import map, the stylesheet and the HUD root.
- `src/main.js` – renderer, camera and the frame loop.
- `src/scene.js` – the scene lifecycle and manager.
- `src/scenes/BootScene.js` – the whole game: HUD, input, resident simulation,
  saves and the close settlement view.
- `src/planet.js` – the globe, atmosphere, star field and region markers.
- `src/regions.js` – regions, their daily simulation and the weather rules.
- `src/landscape.js` – the island's terrain, paths and habitats.
- `src/hud.js` – DOM controls and readouts.
- `src/icons.js` – the bundled Lucide symbols as CSS variables.
- `styles/main.css` – the cream-and-gold HUD and its responsive layout.

## Notes

The preview runs the game in a browser. Haptics are declared in the game's
haptics file but do not play in a browser.
