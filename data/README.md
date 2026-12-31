# data/

What the harvest scripts in `tools/` read and write. **None of it is loaded by
the app** — the shipped `index.html` carries its own baked copy. Deleting
anything here breaks the next harvest, not the binder.

| File | What it is | In git? |
|---|---|---|
| `played-stock.json` | cards seen played-condition at TCG Corner. Real data, not rebuildable from anywhere — it is a record of what was in stock when it was looked at | **tracked** |
| `tcgc-prices.json` | raw TCG Corner harvest, ~440 kB. Rebuilt by `tools/ae-prices-tcgcorner.pl` | ignored |
| `ae-catalogue.json` | Asian-English set-code cache, ~300 kB. Rebuilt by `tools/ae-lookup.pl --refresh` | ignored |
| `pc-prices.json` | raw Players Club HK harvest. Rebuilt by `tools/pc-prices-playersclub.pl`. Absent until you run it | ignored |

The ignored three are intermediates — large, reproducible, and out of date the
moment a shop changes a price. `played-stock.json` is the one to be careful
with.

The OCG-JP chain does not use this folder; it hands off through `/tmp`.
