# GET /api/norcal (Kyvan's, unchanged)

**200** `NorcalData`: `{ season, at, source, events: NorcalEvent[] }` (see data-model.md)
**502** `{ "error": "<message>" }`. The client then keeps its cached copy or shows FIRST's list only.

Cache: server `cacheLife({ stale: 300, revalidate: 900, expire: 86400 })`; client `localStorage` for 30 minutes.
