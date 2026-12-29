# engine-lab

The lab plays seeded openings twice with colors reversed. It uses the game's
`applyMove` and `checkTurnEnd` after every move, including the opening. The
initial position counts toward repetition. Pawns promote to queens. Only games
still live after 200 searched plies are adjudicated by material (a rook ahead
wins). The reported ply count excludes the opening.

## Run a match

The standalone runner compares the passed-pawn and mobility leaves from
experiment #12 on the **same current search**.

```sh
npx esbuild tools/engine-lab/run-selfplay.ts --bundle --platform=node \
  --format=esm --outfile=build/selfplay.mjs \
  && node build/selfplay.mjs 20 2 1
```

Arguments are games, depth and seed. Defaults are 100, 2 and 1. Choose an even number of games.
Each pair uses one seed, so 20 games starting at seed 1 use seeds 1–10.
The five pair counts show how often the candidate earned 0, ½, 1, 1½ or 2
points across both colors. Use pairs as the sampling unit. A score of 50%
alone does not establish non-regression.

## Compare search revisions

To compare two complete searches, import each revision's `negamax` in a
temporary runner alongside `runMatch`. Bundle both module trees so each
search retains its own dependencies. The lab supplies the same referee and
opening to both engines and leaves their default evaluators intact.

```ts
import './dom-shim.js';
import { runMatch } from './selfplay.js';
import { negamax as candidate } from '../../src/chess/ai.js';
import { negamax as baseline } from '/path/to/prior/src/chess/ai.js';

console.log(
  runMatch({ games: 20, depth: 4, seed: 1, engines: { candidate, baseline } }),
);
```

For strength decisions use the UI default depth 4 and at least 160 games
across disjoint opening blocks. Check the overall score and block results
against the acceptance criteria in the ledger. Lower depths are exploratory.

## Ledger

`experiments.jsonl` records each experiment, its results and the decision.
Read it before starting a new experiment and append the findings afterward.
