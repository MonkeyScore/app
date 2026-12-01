# Melody Lab

From the repository root:

```sh
node tools/serve.js
```

Open [Melody Lab](http://localhost:8173/tools/melody-lab/). The local player uses MonkeyScore's renderer and synth. Everything runs in the browser with no network services or extra dependencies.

- **Compare** plays two takes with the same seed, resolved key, length, and tempo. Try Random, Weighted notes, or Melodic phrases. The Musical weights panel adjusts the two melodic algorithms. Set a weight to zero to hear its effect, or set Phrase candidates to one to turn off phrase selection.
- **Range study** runs all three algorithms over matched seeds. It measures average coverage per run after 16, 64, and 256 notes and the share of runs that reach every legal MIDI pitch. The chart shows visit counts for each pitch, so frequent center notes and rare edge notes are visible even when total coverage is high. Written positions distinguish treble from bass. All trials in one study use the same resolved key. Random runs use MonkeyScore's existing generator and report any out-of-range output from its MIDI fallback. Download the JSON to compare studies or inspect individual runs.
- **Blind ratings** gives you four matched sets of three clips in shuffled order. Listen to each complete clip and choose from −2 (Very bad) to +2 (Very good). Your round resumes after reloading the page. Use **Discard round** to clear the unfinished round. Once complete, compare each algorithm's mean and rating distribution. Download the JSON to share exact clips, settings, and ratings. Ratings are stored in this browser at this local address.
- **Phrase completeness** is a separate blind test under Blind ratings. It compares 15 and 16 notes with and without tonic endings. Each set shares a 13-note opening and the same approach note. The 16-note versions insert a connecting note before the approach. The four sets use Weighted notes, C major, treble clef, and 192 BPM. Use **Download phrase ratings** to export the four conditions and their scores.

The two melodic generators always keep fitted MIDI bounds and the per-staff maximum leap. Grand-staff takes switch staves at some phrase boundaries. The range study uses continuous streams, while the player and blind ratings use finite takes with endings.

Run the standalone checks with `node --test tools/melody-lab/lab.test.js`.
