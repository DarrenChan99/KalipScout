# Quickstart: verify 012

```bash
cd web
npm run typecheck && npm test            # SC-2
GOOGLE_CLIENT_ID= npm run dev &          # :3100, proxy open
node scripts/shots.mjs http://localhost:3100   # SC-1: writes ../docs/ui/{desktop,phone}/*.png, fails on horizontal scroll
rtk grep -n "#6E50FF\|#9D86FF\|#1A1826\|#14121D" app components scout   # SC-3: expect no hits in in-scope files
```

Compare each PNG with its board (G–W) at https://claude.ai/artifact/TtYPfxP1mLgxgMCpmznE4b: same sections, order,
colors (tiers purple + icons, per-award colors, lavender EPA chips, thinking orbs on Record), no clipped text.
Manual: press 1–7 on an event (tabs switch); focus an input and press 2 (nothing); open Scout tab and press 2 (nothing);
turn on reduced motion (planet is still).
