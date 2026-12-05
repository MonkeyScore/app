# Melodic generation — research handoff

**Date:** 2026-12-06  
**Status:** Proposal / ready for experimentation; not implemented by this document  
**Code baseline:** [`a2faa932e70d`](https://github.com/MonkeyScore/app/tree/a2faa932e70d72a51bd876ccbdb88e8c2f0886e1)  
**Related:** [DESIGN.md](DESIGN.md), [Melody Lab](tools/melody-lab/README.md)

## 1. Goal

Generate original, musically coherent piano sight-reading exercises rather than unrelated random pitches. A good exercise should feel like a small composed melody: recognizable ideas, logical continuation, some tension and resolution, and occasional unexpected but plausible notes. It must still exercise reading skills instead of allowing the player to guess every next note.

The proposed approach is **hierarchical, rule-based probabilistic composition with hard difficulty constraints**, optionally enhanced later by learned Markov probabilities. Start with tonal Western music (the major, natural minor and harmonic minor keys already supported). This is a stylistic target, not a universal definition of a good melody.

Keep the generator lightweight, offline, reproducible and suitable for vanilla JavaScript ES modules. No AI service, neural model, backend, new runtime dependency or external training corpus is needed for the first implementation.

### Non-goals for the first implementation

- Replacing the existing Random, Melodic or Harmony modes before evaluation.
- Changing ranked tests, scoring semantics, the renderer, or lesson curricula.
- Full composition, human-like performance, or arbitrary polyphonic counterpoint.
- Adding duration-bearing notation, measures or tempo to the pitch-only trainer.
- Guaranteeing pleasant melodies by numerical heuristics alone.

## 2. Research and rationale

| Approach | Strength | Weakness / decision |
| --- | --- | --- |
| Independent weighted random notes | Simple and controllable | Local plausibility without long-range relationships; retain as baseline. |
| First-order Markov chain | Learns local transitions | Can wander, loop or miss the ending. |
| Variable-order Markov model | Uses longer melodic context and repetition | Needs suitable licensed data and smoothing/backoff; optional later. |
| Rule-based probabilistic composition | Interpretable, tunable, easy to constrain | Hand-tuned preferences need listening experiments; recommended initial engine. |
| Hierarchical musical grammar | Plans motifs, phrases, harmonic functions and cadences | Needs feasible lower-level realization; use a small grammar, not a general parser. |
| Constrained generation / bounded search | Can satisfy end goals and difficulty simultaneously | More work than greedy sampling; use when needed for cadence and voicing feasibility. |
| Neural generation | Can learn rich musical patterns | Training/deployment and controllability are unnecessary for the first release. |

### Sources to consult during implementation

1. François Pachet and Pierre Roy, [Markov Constraints: Steerable Generation of Markov Sequences](https://www.francoispachet.fr/markov-constraints-steerable-generation-of-markov-sequences/) and [Finite-Length Markov Processes with Constraints](https://ijcai.org/proceedings/2011/113). The key idea is to condition musical sequences on constraints, including positions/endings, rather than generate freely and hope for a good result. The [Continuator repository](https://github.com/fpachet/continuator) is a related implementation to investigate. Do not assume any of these need to be imported into MonkeyScore.
2. Marcus T. Pearce, [IDyOM (Information Dynamics of Music)](https://github.com/mtpearce/idyom). Variable-order prediction offers a framework for quantifying how expected or surprising an event is given context. Human expectation is not the same as a generator's own sampling probability; user ratings are still needed.
3. [Automatic melody composition based on a probabilistic model of music style and harmonic rules](https://doi.org/10.1016/j.knosys.2014.08.018). Relevant hybrid of rhythmic/melodic statistical models and harmony.
4. [Temporal-Scope Grammars for Polyphonic Music Generation](https://www.cg.tuwien.ac.at/research/publications/2021/eibens-2021-tsgpmg/eibens-2021-tsgpmg-preprint.pdf). A useful model for planning hierarchical structure and multiple voices.
5. [The Interconnections of Music Structure, Harmony, Melody, Rhythm, and Predictivity](https://doi.org/10.1177/20592043241234758). Investigate how structural repetition interacts with prediction.
6. Trevor de Clercq and David Temperley, [A corpus analysis of rock harmony (2011), Table 3](https://davidtemperley.com/wp-content/uploads/2015/11/declercq-temperley-pm11.pdf#page=15). **Already used in this repository** for root-transition counts. This is a rock-harmony corpus, not a universal model of tonal music; use as a baseline/prior and compare with phrase-functional harmony.

The literature motivates the components, but does not validate the particular proposed weights, settings, or listening outcomes for this app. Treat them as hypotheses.

## 3. What already exists (do not duplicate it)

| File | Current role and relevance |
| --- | --- |
| [js/music.js](js/music.js) | Pitch, clef, key/spelling, staff ranges, random generator, chord shapes and shared `PracticeItem` / `GenerationOptions` model. |
| [js/melody.js](js/melody.js) | `singleNotePools`, `melodyNote`, `weightedPick`, `weightedNoteScore`, and production `createMelodicStream`. Already scores stepwise motion, scale degrees, resolution, variety, register coverage and tonic endings. Phrases are centered around 15 prompts. It plans ahead and retains state across refills. |
| [js/melody-chords.js](js/melody-chords.js) | Precomputed single-staff voicings, chord density, inversions, max size, bottom-note leap constraints and spelling. Top notes carry melodic direction. |
| [js/harmony.js](js/harmony.js) | `scaleTriads` and `nextTriad`: diatonic triads plus the de Clercq/Temperley transition table. |
| [js/harmony-practice.js](js/harmony-practice.js) | `createHarmonyPractice`: shared chord batches, per-hand styles and attack spacing; bass below C4 and treble at/above C4 in grand staff mode. Already emits combined two-hand targets. |
| [js/test-run.js](js/test-run.js) | Resolves key, range, difficulty, generation mode and effective length, constructs a stream and passes its `take(count)` to the engine. |
| [js/levels.js](js/levels.js), [js/settings.js](js/settings.js), [js/setting-defs.js](js/setting-defs.js) | Generation modes and settings. Ranked presets retain Random; only custom practice uses melodic/harmony preferences. |
| [js/lessons.js](js/lessons.js) | Existing curated lesson prompt pools; shares weighted scoring for melodic lesson practice. Keep lesson constraints intact. |
| [tools/melody-lab/](tools/melody-lab/) | Existing experimental harness: Random, Chord batches, Weighted notes and Melodic phrases; seeded takes, phrase contours, harmony and motif weighting, multiple candidate phrases; matched-seed coverage, blind ratings, phrase completeness and two-hand chord-change clarity experiments. |
| [tests/melody.test.js](tests/melody.test.js) | Existing production regression tests for exact length, refill invariance, MIDI fitting, coverage, chords and integration. |
| [tools/melody-lab/lab.test.js](tools/melody-lab/lab.test.js) | Standalone lab tests. |

**Important:** This is not a greenfield feature. The production melodic mode already covers much of the local note scoring, and the lab has an initial hierarchical phrase experiment. The improvement proposed here is to connect these ideas into **explicit phrase-level harmonic planning, reusable motif relationships, goal-aware realization, and genuinely coordinated hands** while preserving the coverage needed by a trainer.

## 4. Inputs and output contract

Keep the existing `GenerationOptions` and settings as the primary public interface; introduce composition-specific preferences as internal/lab options initially. Do not create a parallel music representation unless a concrete limitation demands it.

| Concept | Mapping in MonkeyScore |
| --- | --- |
| Left hand / right hand | Bass / treble clef in current conventional piano mapping. |
| Both hands | Grand staff; distinguish alternating one-hand prompts from simultaneous two-hand attacks. Clef, physical hand and pitch range are separate concepts if expanded later. |
| Scale | Resolved `fifths`, `minor`, `harmonic` from `resolveKey`. Resolve a random key once per run, not once per phrase. |
| Length | Number of reading targets, not individual pitches or measures. Use `wholeGroups` for memory/ear as today; Time and Attack are unbounded streams. |
| Range | `staffRange` and ledger lines, intersected with allowed MIDI range per staff. |
| Intervals | Existing `maxLeap` uses written diatonic distance, not semitone distance; honor existing single-note / bottom-voice semantics. |
| Chords | Existing `chords`, `chordStyle`, `maxChordNotes`, `chordPower`; reuse legal voicings and applicable per-hand Harmony options. |
| Accidentals | Respect existing settings and spelling rules, including harmonic-minor raised seventh. Do not silently replace chromatic practice by diatonic-only generation. |
| Seed | Inject an RNG; reuse the lab's seeded RNG for reproducible experiments, including resolved keys. |
| Musical preferences | Experimental temperature, motif strength, harmony strength, contour strength, cadence strength, exploration/coverage strength; separate from difficulty. |

Output should remain `PracticeItem[]` consumed by the current engine (with a stream exposing `take(count)`):

- Ordinary item: `{ staff, notes: Pitch[] }`.
- Grand staff simultaneous attack: use the existing `bassCount` partition and combined pitches used by Harmony practice. Preserve staff assignment, ordering, and no duplicate sounding MIDI pitches in a target.
- Existing optional annotation fields: `chordName`, `batchStart`. Extra debug metadata (phrase ID, planned chord, score contributions, motif, seed) can stay lab-side until justified.

A chord counts as one reading target. A held accompaniment note must not become a repeated reading target merely because another hand attacks; currently use the existing attack-only model. True sustain/duration representation is a separate follow-up.

### Hard constraints versus soft preferences

Hard constraints must filter candidates **before** scoring:

- Enabled staves/hands, legal written and sounding pitches, key/accidental policy.
- Requested output count (finite), available MIDI keys, ledger-line limits.
- Per-staff leap bounds, allowed chord family and size, unique MIDI pitches and valid staff assignment.
- For simultaneous hands: no unwanted crossing/same MIDI pitch; enforce per-hand constraints on the correct partition.
- No empty targets, undefined pitches, infinite loops, or unbounded search.

Soft preferences: stepwise direction, melodic contour, chord membership, phrase closure where feasible, motif recurrence, voice leading, chromatic tendency/resolution, variety, coverage and surprise. Chord density is a distribution, not an exact number in every exercise; smaller playable voicings remain acceptable under the current contract.

If a constraint makes the desired musical result impossible (e.g. no tonic available or a one-key range), relax *musical* goals, not hard reading constraints. Use the current app's no-playable-notes behavior for an empty pool. For a requested both-hands exercise with one unavailable hand, explicitly decide whether to report impossibility or follow the existing available-staff fallback; never silently claim two hands were generated. Validate that any fallback terminates and remains playable.

## 5. Proposed algorithm

### 5.1 Plan first, realize second

```mermaid
flowchart TD
    A[Run settings and seed] --> B[Legal note and voicing pools]
    B --> C[Phrase and motif plan]
    C --> D[Harmonic plan]
    D --> E[Pitch and hand realization]
    E --> F{Playable and coherent?}
    F -->|Yes| G[Queue practice items]
    F -->|No| H[Bounded retry or relax soft goals]
    H --> E
```

Build one complete phrase or small phrase group at a time, then queue its immutable items. Generate further phrases lazily when the queue empties, not based on the engine's refill size. Maintain per-hand pitch history, motif memory, recent note history, harmony and coverage state across phrase/refill boundaries. Never change previously emitted notes. Fixed-length runs plan their final phrase against the remaining count; infinite streams plan regular local endings without a synthetic global final cadence.

### 5.2 Phrase grammar and motifs

Use a few explicit phrase patterns (not a large grammar):

- `A A'`: introduce an idea, then develop it and close.
- `A B`: question and answer with contrast.
- `A A' B A''`: reuse, contrast, and return for longer exercises.
- Very short lengths: a single miniature phrase, no forced repetition or cadence.

Each phrase has a length, role (opening/development/contrast/closing), optional tonal target, contour (arch, rise, fall, wave), and motif relationship. Treat length as number of attacks; do not introduce measures into production notation.

Represent motifs as a few scale-degree/diatonic intervals with optional start degree and register (e.g. `[+1,+1,+2]`, yielding C–D–E–G in C major). Capture the actual realized motif, then use a copy, diatonic transposition, interval change, inversion, fragmentation, or changed ending. Preserve recognizable aspects while changing enough to avoid repeated drill answers. Motifs must be realizable inside the current range and leap limits; score approximate variants if exact ones are impossible.

Give phrases different roles. Opening and continuation may end on an unstable scale degree; an answer can resolve to a stable tone. A final tonic should be strongly preferred when feasible, never forced for all restricted pools.

### 5.3 Shared harmonic planning

Generate an internal sequence of harmonic regions, even for single-note melodies. Reuse `scaleTriads` and the weighted transition data in `harmony.js`. Make transitions sensitive to phrase role (e.g. tonic → departure → dominant → tonic in suitable major phrases; equivalent scale-aware minor functions).

Do not require chord changes at fixed intervals in all phrases. Start with a tunable region length in attacks, perhaps 3–5, and compare against the existing chord batches. Permit harmonic prolongation, shorter final regions and variation. In natural minor, use available minor-mode functions; do not introduce an unavailable raised seventh. In harmonic minor, the existing spelled raised leading tone is valid. If a key has too few feasible degrees/voicings, choose chords that share playable notes or weaken the plan.

Favor chord tones at structural anchors (region onset, phrase ending, strong positions in the lab's audition grid). Allow non-chord tones between anchors: passing notes, neighbors, delayed resolution, scale runs. Chromatic notes where permitted should remain represented and usually resolve plausibly. These are musical biases, not requirements that every note belongs to a triad. Keep the decision separate from whether a chord is actually displayed or played.

### 5.4 Realize pitches with weighted constrained sampling

Reuse the existing log-score approach from `weightedNoteScore` / `weightedPick`. For each legal candidate, calculate a sum of independent, tunable preferences:

```text
score =
    stepwiseMotion + leapRecovery + tonalStability
  + harmonicFit + structuralAnchorFit + resolution
  + contourFit + motifFit
  + novelty/coverage - repetitionPenalty
  + optionalLearnedLogProbability
```

- Prefer steps and thirds to large leaps, without eliminating the larger allowed intervals.
- After a large leap, favor opposite-direction stepwise recovery where practical.
- Reward the active chord's tones on anchors; reward contextually appropriate passing/neighbor relationships elsewhere.
- Favor an achievable planned contour, rather than always gravitating toward the center.
- Discourage accidental oscillations, excessive consecutive identical pitches and redundant sequences, while allowing intentional motif repetitions.
- Keep separate coverage rewards for underexposed written positions, MIDI pitches, permitted chromatic spellings, interval sizes and hands. Avoid allowing the melody score to collapse practice diversity.
- Use a controlled exploration component, not unconstrained randomness.

The existing baseline has hand-tuned weights, phrase lengths and exploration probabilities. Reuse them as a starting point; any new values are experimental.

Compute probabilities from stable softmax, subtracting the maximum log score before exponentiation:

```text
P(candidate i | context) =
    exp((score_i - maxScore) / temperature)
    / sum_j exp((score_j - maxScore) / temperature)
```

Lower positive temperature increases predictability; higher temperature increases variation. Start near 1.0 and compare profiles such as 0.7, 1.0 and 1.3. Keep musical surprise separate from notation difficulty. Temperature does not override constraints.

Use information content `-log2(P_ref(note | context))` as a diagnostic, ideally under a fixed reference predictor (not the temperature-adjusted sampling distribution itself). Track surprise distribution and phrase-level peaks, not only average surprise. IDyOM-style evaluation is a later option. A high surprise score is not automatically bad or pleasurable.

### 5.5 Goal-aware search and reliability

Simple greedy sampling can make a desired ending unreachable. Before committing early choices, use a small look-ahead/reachability calculation or backward feasible sets over legal transitions for planned anchor notes. For the first lab prototype, compare drawing several full candidate phrases (the lab already tries four) and ranking them using a phrase-level score.

Phrase-level quality should include harmonic-anchor fit, motif consistency, cadence achievement when feasible, contour, interval/accidental diversity, and playable coverage. A bounded beam search or backtracking is a second step if sampling struggles; a general constraint solver is unnecessary initially.

When evaluating multiple candidates, use temporary per-candidate state and update coverage/history only for the selected phrase. Bound the candidate count, phrase length, retries and memory; stable deterministic tie-breaking and RNG consumption are necessary for reproducibility. Retain a guaranteed legal fallback path and avoid retry-until-success loops.

### 5.6 Coordinated hands and chords

- **Right only:** a melody in the treble range; optionally attach legal inner chord tones with the melody as an outer voice.
- **Left only:** a bass-register melody, or a harmonic bass exercise when requested; do not assume the left hand can only play accompaniment.
- **Grand alternating:** preserve one target at a time; plan a musical handoff between phrases/segments and track the prior pitch separately on each staff.
- **Grand simultaneous:** share one harmonic timeline, never generate independent unrelated streams. Plan melodic anchor notes first (usually treble), then choose bass roots, roots/fifths, legal block chord voicings or broken-chord attacks. Prefer voice leading and manageable per-hand movement, common tones and chord inversions. Compare against existing Harmony practice.
- Integrate melody-attached chords by selecting legal voicings that fit the intended outer note and respect chord style, size, spelling, density and each hand's leap limit. Do not simply add random notes after melody validation; validate the realized voicing.
- Restrict the initial two-hand implementation to synchronized attacks and the already supported per-hand spacing patterns. More complex independent rhythms, held notes, inversion/counterpoint exercises and meter-aware accompaniment are future stages.

### 5.7 Illustrative result (not an algorithm output)

For eight four-attack segments in C major, a possible skeleton is:

| Segment pair | Role | Harmonic regions | Example melody pitches |
| --- | --- | --- | --- |
| 1–2 | A: idea | I → V | C D E G / F E D D |
| 3–4 | A': variation | I → IV | C D E G / A G F F |
| 5–6 | B: contrast | IV → V | A C B A / G F E D |
| 7–8 | A'': return | I → V → I | C E D G / G D C C |

The example is illustrative only, with pitch classes rather than fixed octaves. Actual register, intervals, chord/accidental limits and feasibility come from settings; the sequence is not a test fixture or a preset to replay.

## 6. Implementation plan

### Phase 0 — Establish baselines

- [ ] Read the existing implementation and run `npm test`, `npm ci` + `npm run typecheck`, and `node --test tools/melody-lab/lab.test.js`.
- [ ] Record paired seed/settings baselines in Melody Lab for Random, Weighted notes, Melodic phrases, Chord batches and production Melodic/Harmony as applicable.
- [ ] Verify current range, leap, chord and refill semantics; distinguish known baseline fallbacks from proposed strict playability.
- [ ] Leave existing modes intact.

### Phase 1 — Lab-only hierarchical monophonic prototype

- [ ] Add a new experimental algorithm ID (e.g. `structured`); do not replace existing lab selectors.
- [ ] Reuse pitch pools, note scoring, seeded RNG and harmony functions. Keep reusable pure JS code modular; avoid importing lab UI from production.
- [ ] Implement phrase grammar, harmonic-region planning, contour, and motif variations with bounded candidate realization.
- [ ] Add reachability-aware cadence planning or bounded repair.
- [ ] Provide editable preferences in the lab only if needed for tuning; record all in exported experiment JSON and bump the generator version when behavior changes.
- [ ] Compare treble, bass and alternating grand staff with matched constraints and seeds.

### Phase 2 — Chords and both hands

- [ ] Integrate legal voicings and per-hand histories; compare melody-guided chord selection with production `melody-chords.js`.
- [ ] Integrate shared harmony, simple bass accompaniment and simultaneous targets using `bassCount`; preserve the Harmony mode as a baseline.
- [ ] Extend the lab's two-hand tests beyond chord-change clarity to melody coherence, accompaniment fit and playability.
- [ ] Test narrow MIDI ranges, unavailable staves, chromatic allowances and one-note pools.
- [ ] Confirm that renderer, input matching and ear playback agree on the pitches and hands.

### Phase 3 — Evaluate, then promote to optional custom practice

- [ ] Run the experiments below, collect ratings and tune the prototype before modifying the default experience.
- [ ] If results justify promotion, refactor successful components into production modules such as `js/phrase-plan.js` and `js/structured-melody.js` (names proposed, not mandatory). Reuse shared helpers rather than maintaining duplicate generators. Avoid a circular dependency between harmony and melody helpers.
- [ ] Add a separate experimental/custom generation mode, wired through `settings.js`, `setting-defs.js`, `levels.js`, `test-run.js`; review presentation profiles, share links, results/history keys and any generation-dependent UI.
- [ ] Preserve ranked Random generation and separate practice statistics/PBs from legacy modes. Do not change existing lesson generation or saved settings without a deliberate decision.
- [ ] Verify Notes/Time/Attack plus Memory/Ear integration, effective group lengths, retries, existing auto-refills, offline behavior and performance. Update DESIGN/README after implementation.
- [ ] Decide whether to replace or evolve an existing mode only after user approval and evidence.

### Phase 4 — Optional extensions (not prerequisites)

- [ ] If pitch-only evaluation succeeds, explore explicit rhythms: allowed durations, meter, measure count, rests, ties, syncopation, beat-aware chord changes and rhythmic motif variation. This requires notation/playback/input model work; do not pretend existing prompts have measured rhythm.
- [ ] Explore a small variable-order Markov model trained offline on suitable licensed symbolic music. Use relative scale degrees/intervals and optionally rhythm/harmony, with interpolated backoff and smoothing. Store compact frequency tables rather than requiring a neural network.
- [ ] Assess [music21](https://github.com/cuthbertLab/music21), [Essen Folksong Collection](https://github.com/ccarh/essen-folksong-collection), and [MTCFeatures](https://pvankranenburg.github.io/MTCFeatures/introduction.html). Verify licensing of code, scores, data and derived tables before any redistribution; some Essen distributions restrict commercial use. Avoid including protected source melodies.
- [ ] Evaluate information-content predictions and configurable styles only if they improve the measured experience.

## 7. Evaluation and acceptance criteria

### Automated correctness

Reuse the Node test runner and existing helper assertions. Add deterministic coverage for:

- [ ] Exact finite target count, including 1, 2, short nonstandard lengths, 15/16, 32, 64 and 999; no emission beyond the requested length.
- [ ] Same resolved settings, algorithm version and seed produce identical items and metadata. Same stream consumed as one call, varied refill sizes, or one target at a time produces identical prefixes for finite and unbounded runs.
- [ ] All supported key signatures and modes, harmonic-minor spelling and chromatic/non-chromatic settings; use actual `midiOf` and `diatonicOf` rather than conflating the two.
- [ ] Every enabled clef and both-hands/alternating case, including MIDI bounds that intersect one staff, both, or neither. Single-note and tight-range cases terminate without invalid output.
- [ ] Every target is nonempty, legal and ordered; no duplicate MIDI pitches; chord limits/density and per-hand leap semantics are observed across phrases/refills, including the bottom of each voicing.
- [ ] Correct `bassCount`, staff and notes partition for two-hand attacks; both hands share the planned chord context.
- [ ] When the planned ending is feasible, test reachability/realization using known fixtures. When impossible, relax closure without relaxing hard constraints.
- [ ] Ranked presets still generate Random, lesson pools remain authoritative, and existing result/memory/ear/attack behavior passes regression tests.
- [ ] Measure performance at long lengths and repeated refills on representative desktop and mobile hardware; ensure bounded memory and no noticeable UI blocking. Record a baseline before choosing a strict latency budget.

### Music quality and training usefulness

Expand existing Melody Lab rather than creating another player. Compare algorithms on identical resolved key, ranges, lengths, enabled accidentals, hand patterns, chords, seed pairs and audition tempo. Randomize anonymized A/B playback order; collect complete-clip ratings, retain reproducible settings, raw pitches, algorithm version and seed. Start with small manual rounds; do not present them as conclusive scientific evidence.

Rate dimensions separately:

1. Melodic coherence / sounding like a musical phrase.
2. Recognizable motif / satisfying continuation versus needless repetition.
3. Phrase ending / clarity of resolution.
4. Balanced predictability and surprise.
5. Harmony and coordination of hands.
6. Reading challenge (neither trivial to guess nor unnecessarily chaotic).

Track quantitative diagnostics alongside ratings:

- Written-position and MIDI-pitch coverage at 16, 64 and 256 targets (shared denominator and matched configurations); note any Random MIDI fallback separately.
- Actual interval distribution, accidental exposure, repeated pitches/loops, per-hand use, chord density and chord-family distribution.
- Motif recurrence/transformation and phrase-end goal fulfillment where feasible.
- Structural chord-tone and passing-tone behavior, contour, harmonic transitions and approximate information content.
- Performance and constraint violation count.

**Suggested promotion gate:** zero hard constraint violations in a broad deterministic test matrix; no regressions in test suite or refill behavior; meaningful preference in matched blind listening comparisons versus both the current melodic generator and Random; comparable exercise coverage appropriate to the selected difficulty. Investigate trade-offs rather than declaring success on a beautiful-sounding clip alone. Set numerical quality/coverage thresholds after measuring baseline variance. The user should approve the resulting musical behavior before making it the default.

## 8. Decisions still open

- Which phrase lengths and motif/contour strengths sound best in pitch-only exercises? Existing 15-note phrase and lab 6–10-note phrase approaches are useful baselines.
- How often should harmonic regions change, and should endings be open or closed? Reuse the existing blind phrase-completeness and two-hand experiments.
- How strong should coverage/exploration be relative to musical expectations, particularly in wide chromatic ranges?
- Does simultaneous accompaniment meaningfully improve melodic coherence without making the exercise too predictable or harder than intended?
- Should successful structured generation become a new practice option, replace Melodic, or unify with Harmony? Decide later; no mode replacement is approved by this handoff.

**First implementation task:** add the structured monophonic prototype to Melody Lab, with deterministic phrase/harmonic planning, motif relationships, constrained log-score sampling and bounded candidate selection; run the existing and additional comparisons. Do not modify production behavior until the experiment has been evaluated.
