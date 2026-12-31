# tools/

The harvest scripts. They fetch prices and set lists from the shops, then bake
the result into `src/binder.html`. **Run them from the repository root**, not
from inside this folder — they resolve `src/` and `data/` relative to where you
are standing.

Nothing here runs in the app. The app ships with the data already baked in.

The full account of what each one does and why is `TECHNICAL.md` at the root.
This file is only the index.

## Asian-English, in order

| # | Script | Does |
|---|---|---|
| 1 | `ae-prices-tcgcorner.pl` | TCG Corner prices → `data/tcgc-prices.json`, plus `data/played-stock.json` |
| 2 | `pc-prices-playersclub.pl` | Players Club HK prices → `data/pc-prices.json` |
| 3 | `verify-harvest.pl --partial` | sanity-checks the harvest before it touches the engine |
| 4 | `ae-bake.pl` | writes both price blocks into `src/binder.html` |
| 5 | `node src/build.js` | rebuilds `index.html` — without this the new prices never ship |
| 6 | `verify-harvest.pl --baked` | confirms what actually landed |

## OCG-JP, in order

| # | Script | Does |
|---|---|---|
| 1 | `jp-sets.pl` | set prefixes from 2017 on → `/tmp/jp_sets.tsv` |
| 2 | `jp-prices-yuyutei.pl` | Yuyu-tei prices → `/tmp/yt_rows.tsv` |
| 3 | `jp-catalogue-yugipedia.pl` | card names from Yugipedia → `/tmp/jp_cat.json` |
| 4 | `jp-bake.pl` | folds all three into `/tmp/jp_blocks.json` |
| 5 | `jp-write.pl` | writes the blocks into `src/binder.html` (`--dry-run` to check first) |
| 6 | `node src/build.js` | rebuilds `index.html` |
| 7 | `verify-harvest.pl --baked` | confirms what landed |

The OCG-JP chain hands off through `/tmp`, so the order is not optional — each
step reads the file the one before it wrote.

## Helpers, run on their own

| Script | Does |
|---|---|
| `ae-lookup.pl` | what is this set code, who stocks it. `--refresh` rebuilds `data/ae-catalogue.json` |
| `jp-rarity-map.pl` | the one place that knows every rarity spelling both JP sources use. Required by the others, not run directly |
| `get-prices-from-browser.js` | fallback when Perl is not available — paste into the shop's own console, it downloads `tcgc-prices.json` |

## The weekly run

`.github/workflows/prices.yml` runs the Asian-English chain on a schedule and
commits the result. The OCG-JP chain is manual (`workflow_dispatch`, region
`jp`).
