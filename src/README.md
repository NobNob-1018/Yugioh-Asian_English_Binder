# src/

What you edit. `index.html` at the root is built from these three and must
never be edited directly — the next build throws the change away.

| File | Is |
|---|---|
| `binder.html` | the engine: ~9,000 lines of script, the markup, and about 1.5 MB of baked card and price data. The harvest scripts write here |
| `skin/cyber-onyx.css` | the DuelBinder look |
| `skin/cyber-onyx.js` | the DuelBinder shell — nav, rail, panels, the binder case |
| `build.js` | the build |

```bash
node src/build.js      # src/* -> index.html
```

The build copies the engine byte for byte, injects the stylesheet, injects the
shell **inside the engine's closure** (the engine is one IIFE that exports
nothing, so a separate `<script>` tag would see none of its functions), and
applies six surgical patches. Each patch must match exactly once, so a rename
in the engine fails the build rather than silently dropping a feature.
