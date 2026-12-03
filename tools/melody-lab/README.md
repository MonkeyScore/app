# Melody Lab

From the repository root:

```sh
node tools/serve.js
```

Open [Melody Lab](http://localhost:8173/tools/melody-lab/). The local player uses MonkeyScore's renderer and synth. Everything runs in the browser with no network services or extra dependencies.

- **Compare** starts with Random and Chord batches at the same seed, key, length, and tempo. Set **Notes per batch** and press **Generate** to change how often the chord changes. The chord name appears above the staff. Weighted notes and Melodic phrases are also available in the take selectors.
- **Range study** runs the generators over matched seeds. It shows average pitch and staff-position coverage at 16, 64, and 256 notes, plus counts for each pitch. All generators share the selected range as the denominator, including chromatic pitches when enabled. Chord batches use only in-scale pitches. Random reports any out-of-range notes from its MIDI fallback.
- **Blind ratings** plays four matched pairs from Random and Chord batches in shuffled order. Listen to each complete clip and choose from −2 (Very bad) to +2 (Very good). Your round resumes after reloading the page. Use **Discard round** to clear the unfinished round. Download the JSON to share exact clips, settings, and ratings.
- **Phrase completeness** is a separate blind test under Blind ratings. It compares 15 and 16 notes with and without tonic endings. Each set shares a 13-note opening and the same approach note. The 16-note versions insert a connecting note before the approach. The four sets use Weighted notes, C major, treble clef, and 192 BPM. Use **Download phrase ratings** to export the four conditions and their scores.
- **Two-hand chord changes** under Blind ratings compares four right-hand melodies, each heard solo and accompanied. Rate the clarity of the chord changes from −2 to +2. Use the key, tempo, clip length, batch size, ledger lines and MIDI range from Note settings. The melody stays at or above middle C and favors nearby chord tones, with a maximum written fifth or your smaller leap limit. The left hand chooses a close-position triad below middle C that minimizes movement from its previous voicing. It strikes on the first note of each batch and every four notes within that batch, holding until the next attack or the clip ends. Try 16 notes with four per batch first, then change the batch size for a new round. **Download two-hand ratings** includes the exact pitches for both hands, clip order, settings, seeds, individual ratings, and paired results grouped by batch size.

Chord batches start on the tonic when playable. Each new batch selects a different playable triad in the current scale. The generator uses chord-root transition counts from [de Clercq and Temperley, Table 3](https://davidtemperley.com/wp-content/uploads/2015/11/declercq-temperley-pm11.pdf#page=15), with one added to each eligible transition count so rare changes remain possible. Each batch stays on one staff and favors chord tones the listener has yet to hear within that batch. The MIDI range and maximum written leap still apply.

Run the standalone checks with `node --test tools/melody-lab/lab.test.js`.
