# Short-text language identification in franc

[Results](results.md) · [All paired predictions](predictions.tsv) · [Changes only](changes.tsv) · [Summary by package, length and script](summary.tsv) · [Timing sample](timing.tsv)

This is a paired Top-1 comparison for [franc #83](https://github.com/wooorm/franc/issues/83). For the accuracy comparison, each sample is passed once to each version of `franc(text)` with default options. An exact match with the expected ISO 639-3 code counts as a hit. Every other answer, including `und`, counts as a miss. No list of candidate languages is supplied.

## Reproduce

Use Node.js 22 and a local checkout of the proposed change. The checkout must contain [the original commit](https://github.com/wooorm/franc/tree/398af8b77088974aff4f6c9e4bfd548ea4fb261e) in its Git history. The benchmark directory can live outside the checkout. The recorded run used Node.js 22.23.5 with `trigram-utils` 2.0.1, `n-gram` 2.0.2 and `collapse-white-space` 2.1.0.

From this directory, set the checkout path and install its dependencies if needed. The comparison reads both versions and writes the prediction files and tables in this directory. The last two commands run optional checks.

```sh
export FRANC_ROOT=/path/to/franc
(cd "$FRANC_ROOT" && npm install --ignore-scripts --no-audit --no-fund)
node check.mjs compare
node audit.mjs
node timing.mjs
```

No build, checkout switch or network access is needed during scoring. `check.mjs` uses `git show` for the original sources. It reads the candidate entry point and data files from the working tree. As in [the project build](https://github.com/wooorm/franc/blob/398af8b77088974aff4f6c9e4bfd548ea4fb261e/script/build.js), all three packages share the entry point in `packages/franc/index.js`. The script binds its imports in memory to each package’s own data, expressions and the installed trigram utility. The script checks that the existing ordered trigram dictionaries and script expressions are unchanged, treating equivalent Latin-1 hex escapes as identical. An additional export from the candidate data files is allowed.

The [baseline predictions](baseline.tsv) were saved before scoring the candidate. The comparison recomputes the baseline and verifies its SHA-256 against that file. Running `node check.mjs baseline` explicitly replaces the reference TSV. The default mode is `compare`.

## Three sample sets

- **Full fixtures** use the original [test/fixtures.js](https://github.com/wooorm/franc/blob/398af8b77088974aff4f6c9e4bfd548ea4fb261e/test/fixtures.js). Each package is scored on codes available in its model dictionaries or single-language expressions. Each full text contributes one case. This gives 82 fixtures spanning 76 codes in franc-min and 186 spanning 178 codes in each larger package. The additional languages in franc-all have no extra fixtures here.
- **Short windows** use texts at least 420 Unicode code points long. Each supplies three disjoint 140-point bands anchored at the start, center and end. The band widths are split in the orders 20/40/80, 40/80/20 and 80/20/40 respectively. Each window is counted once. Spaces, combining marks and punctuation are retained. Boundaries can split words. Each of the three lengths contributes three samples per eligible text. Telugu, Amharic, Sinhala and Ol Chiki fixtures fall below the cutoff where present. There are 79 eligible texts in franc-min and 182 in each larger package.
- **Everyday sentences** use [100 short sentences](everyday.json) written for this check in a separate step before running either classifier. Ten examples cover each of Russian, Ukrainian, Bulgarian, Belarusian, German, Dutch, English and Polish, plus ten Northern Uzbek examples in each of Latin and Cyrillic. The 50 Latin and 50 Cyrillic sentences range from 17 to 42 code points. They were composed with AI assistance without copying issue examples or UDHR excerpts. The script verifies the [frozen file hash](everyday.sha256), rejects duplicate sentences and checks that no sentence appears verbatim in the fixtures.

Script groups are determined from each full reference text using the package expressions, before the windows are cut. Each everyday group uses its first sentence for the script label. We check that the expected code is supported for that route. The classifier still determines its own script independently for every input. Percentages weight each input equally within a row. The short total includes all three lengths, so those rows should never be summed again.

## Corpus overlap

The optional [corpus check](audit.mjs) found zero whole-sentence matches across 495 HTML files from the project’s `udhr` 5.2.0 dependency. It extracts document text, lowercases and normalizes to NFC, and treats runs of non-letter, non-mark characters as word separators. It checks for complete word sequences. Shared words, trigrams and related phrases are still possible. The two example sentences in the issue were also excluded from the everyday set.

## Timing

[The timing script](timing.mjs) compares the standard package on the same inputs and prints a TSV to standard output. [The recorded run](timing.tsv) gives median microseconds per call over six batches, alternating which version runs first. Each classifier gets one warm-up batch per group. Each batch cycles through the same inputs. The number of calls is divisible by the number of sentences in that group. Module loading, model construction, startup memory and I/O are excluded. Local machine load and JavaScript engine behavior can shift these timings. A ratio above 1 means the candidate took longer.

## Interpretation

The project derives many fixtures from translations of the Universal Declaration of Human Rights, also used by [the trigram models](https://github.com/wooorm/trigrams#what-is-this). These results measure behavior on familiar material. Windows from one translation are correlated and the three packages reuse much of the same material. The everyday set offers a second check of short conversational text in selected languages. Examples stayed fixed across development runs. Results from earlier runs were available during development. It is small, synthetic and has no independent native-speaker review. It cannot establish expected accuracy on user traffic.

In the TSV files, `key` identifies a fixture or everyday group, `slot` identifies a band or one-based sentence number, and `offset` is a zero-based Unicode code-point index. A gain changes an incorrect answer to a correct one. A loss does the reverse. A changed miss stays incorrect under a different code. The raw prediction files retain all such cases.
