# Data model: 012 UI redesign

No data or schema changes. The only "model" is the design token and lookup tables.

| Entity | Where | Fields |
|---|---|---|
| Palette tokens | `app/globals.css` `@theme` | canvas, card, raised, inset, hairline, control-border, text, text-secondary, text-label, primary, on-primary, primary-deep, red, blue, good, neutral, bad |
| Font tokens | `app/layout.tsx` → css vars | `--font-display` (Lexend), `--font-sans` (Figtree), `--font-mono` (JetBrains Mono) |
| Shape tokens | globals | `--radius-tile 18`, `--radius-control 12`, `--shadow-chunk 0 4px 0 #0A0A0C`, `--shadow-chunk-primary 0 4px 0 #8E7CD9` |
| Tier look | `scout/lib/sim.ts` | `Tier → { icon path, fg, bg, ring }` |
| Award look | `scout/lib/awards.ts` | `type → { icon, tone, color }` |
| EPA scale | `scout/components/charts.tsx` | `pct 0–100 → lavender chip bg` (text always `#15112B`) |
| Event tab | `scout/EventApp.tsx` | `{ id, label, icon, key: '1'…'7', guest: boolean }` |
