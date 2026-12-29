/*
 * Standalone self-play runner. Bundle with esbuild and run with Node
 * (see tools/engine-lab/README.md):
 *
 *   npx esbuild tools/engine-lab/run-selfplay.ts --bundle --platform=node \
 *     --format=esm --outfile=build/selfplay.mjs && \
 *     node build/selfplay.mjs 20 2 1
 *
 * Prints a match summary of the passed-pawn leaf (new eval) vs the mobility
 * leaf (legacy eval). Deterministic for a given seed.
 */
import './dom-shim.js';
import { runMatch } from './selfplay.js';

const games = Number(process.argv[2] ?? 100);
const depth = Number(process.argv[3] ?? 2);
const seed = Number(process.argv[4] ?? 1);

const start = Date.now();
const result = runMatch({ games, depth, seed });
const elapsed = ((Date.now() - start) / 1000).toFixed(1);

const pct = ((result.newScore / result.games) * 100).toFixed(1);

console.log(`self-play: passed pawns vs mobility (experiment #12)`);
console.log(
  `  games=${result.games} depth=${depth} seed=${seed} (${elapsed}s)`,
);
console.log(
  `  new: ${result.newScore} (${result.newWins}W ${result.draws}D ${result.oldWins}L)  old: ${result.oldScore}`,
);
console.log(`  new score: ${pct}% (opening pairs: ${games / 2})`);
console.log(`  end reasons: ${JSON.stringify(result.reasons)}`);
console.log(
  `  pair counts (0, 0.5, 1, 1.5, 2 points): ${result.pairCounts.join(', ')}`,
);
