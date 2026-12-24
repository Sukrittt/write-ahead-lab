# Write-Ahead Lab

A playable workbook for learning data systems. Twelve chapters of 2D and 3D simulations you can poke, crash and repair, each ending in a scored on-call challenge. You play the first engineer at Stagelark, a made-up ticketing startup.

It follows the chapter order of *Designing Data-Intensive Applications* by Martin Kleppmann (O'Reilly, 2017), so it works beside the book or on its own. This is an unofficial study companion. Every explanation, example and simulation is original.

## Run it

Static files, no build step. Open `index.html`, or serve the folder:

    python3 -m http.server 8765

Progress is saved in the browser's localStorage.

## Layout

- `js/core.js`: the engine. Its header comment documents the chapter format and the simulation toolkit.
- `chapters/chNN.js`: one file per chapter.
- `css/lab.css`: styles and theme tokens.
- `vendor/`: three.js r128 and OrbitControls (MIT).

## Test it

Needs the server above, Node 22 or newer, and Google Chrome (the path in `test/run.mjs` is for macOS).

- `node test/run.mjs play ch05` plays every experiment and challenge level of a chapter.
- `smoke.html#ch05` presses every control of a chapter and lists errors.
- `flow.html?audit=1` checks the step-by-step flow of every station.
