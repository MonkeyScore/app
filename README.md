# MonkeyScore

A sight-reading trainer for piano notation, in the spirit of [MonkeyType](https://monkeytype.com).

Live: https://monkeyscore.github.io/app/

See [DESIGN.md](DESIGN.md) for the plan.

## Run locally

Plain HTML + JS modules, no build step. Serve the folder with any static server:

```
node tools/serve.js
```

then open http://localhost:8173.

Run the test suite with `npm test`. Run `npm ci` and then `npm run typecheck` to check
the JavaScript modules that opt in with `// @ts-check`.

## Practice

Choose **Test**, **Lessons**, or **Pieces** in the top navigation. Tests generate notes
in Complete, Timed, Attack, or Zen format. Choose Random, Harmony, or Melodic under
**Settings → Behavior → Note generation**.

In Harmony, **Hand balance** selects the hands and clef. Move it all the way left
for bass, all the way right for treble, or anywhere between for both hands on
the grand staff. Each hand has a slider from single notes to five-note chords.
Intermediate positions set the average number of notes played together. Balance
counts individual pitches, so a three-note chord counts as three. Center the
slider for equal shares over time. A narrow keyboard range can limit chord size.

The practice row starts with **Read**, **Memory**, and **Ear**. Selecting Memory reveals
the Flash preview switch below the row. Turn Flash on to choose a preview duration.
Attack suspends Flash during generated tests.

In **Pieces**, play the selected excerpt from beginning to end at your own pace.
The difficulty menu filters random picks. Search by title, composer or catalogue number
to choose an excerpt. The results heart saves a favourite on this device, and the
practice-row heart limits both random picks and search to your favourites.

The six excerpts use public-domain editions from the [Mutopia Project](https://www.mutopiaproject.org/).
Each excerpt links to its complete score and edition credit. The staff shows written
note values, rests and measure boundaries. Only note attacks require input.
Easy excerpts have short, repeating phrases, medium excerpts add wider leaps or accidentals,
and hard excerpts sustain arpeggios across registers.

## Debug mode

Open the page with `?debug` (or run "toggle debug mode" from the command palette) to get cheat keys on
the test page: <kbd>Enter</kbd> plays the right note or chord, <kbd>Backspace</kbd> a wrong one, and
<kbd>\</kbd> toggles autoplay (right notes every 0.7 s with the odd mistake). `?debug=0` turns it off.

In debug mode, each practice result writes a `MonkeyScore pace` entry to the browser console.
It includes the opening key presses, target completion times, chord window, and first and peak chart samples.

In ear mode, <kbd>'</kbd> toggles the ear tempo test: the next group doesn't play by itself, you ask for it
(space, pedal or the replay button) when you're ready. Each wait is logged (under the staff, in the console
as plain text, or with "copy log") in seconds and beats, next to the pause the app would have picked, with
the batch size, your beat, how soon you started answering and how long the group took.

## Generated data

- `js/data/themes.js`: `node tools/build-themes.js path/to/monkeytype/frontend/src/ts/constants/themes.ts`
- `js/data/glyphs.js`: `python tools/extract-glyphs.py path/to/Bravura.otf` (needs `pip install fonttools`)
- `icons/*.png` (app icons): `python tools/build-icons.py` (needs `pip install pillow`)

## License

GPL-3.0.

- Themes are ported from [MonkeyType](https://github.com/monkeytypegame/monkeytype) (GPL-3.0).
- Music glyph outlines come from [Bravura](https://github.com/steinbergmedia/bravura) by Steinberg (SIL Open Font License 1.1, see [licenses/Bravura-OFL.txt](licenses/Bravura-OFL.txt)).
