# sabrinapalmer.com

Portfolio site (React + Vite + Tailwind), deployed on Vercel from `master`.

## Pages

| Path | What it is | Source |
| --- | --- | --- |
| `/` | Home: intro, main nav, quick links | `src/pages/Home.tsx` |
| `/experience` | Work history | `src/pages/Experience.tsx` |
| `/projects` | Websites, apps, tools and games, grouped by type | `src/pages/Projects.tsx` |
| `/art` | Film photography gallery | `src/pages/Art.tsx` |
| `/contact` | Contact form (EmailJS) | `src/pages/Contact.tsx` |
| `/musicanalyst` | Music Analyst (Spotify export dashboard) | `public/musicanalyst.html` |
| `/networth` | Net Worth Ledger | `public/networth/index.html` |
| `/workout` | Workout planner | `public/workout/index.html` |
| `/quakes` | A Year of Earthquakes (data visualization) | `public/quakes/index.html` |
| `/map` | Redirects to brinamaps.com | `vercel.json` |

BrinaMaps lives in `brinamaps/` and `ios-app/` and deploys as its own Vercel project at brinamaps.com. What it does and
how it is built: `brinamaps/README.md`.

## Adding a page or link

- New standalone page: put it in `public/`, add a rewrite in `vercel.json`, give it a `← sabrinapalmer.com` link back to `/`.
- List it on `/projects`: add an entry to the `projects` array in `src/pages/Projects.tsx` (`type`: `web`, `apps`, `tools` or `games`).
- Home quick links: `src/config/links.ts`.

## Develop

```
npm ci
npm run dev
npm run build
```

## Quakes data pipeline

`/quakes` reads its data from `/quakes/live/<file>`, which `vercel.json` proxies from the `quakes-live` tag. That
tag is moved daily by `.github/workflows/quakes.yml` and force-pushed as a single commit, so the repo doesn't grow:

- `data.json`: last 365 days of magnitude 2.5+ earthquakes (USGS), from `scripts/quakes/build.mjs`.
- `fires.json`, `volcanoes.json`, `fires-cache.json.gz`: from `scripts/quakes/fires.mjs`. Satellite fire detections
  (NASA FIRMS, VIIRS on NOAA-20) counted per 1° square per week; detections within ~9 km of a Holocene volcano
  (Smithsonian GVP) count as volcanic heat instead. The cache keeps per-day counts so each run only fetches what's new.
  Without the `FIRMS_KEY` repo secret only the last 7 days are available; with it, each run backfills 60 more days.

Run it by hand from the Actions tab. Locally: `node scripts/quakes/build.mjs` and
`OUT_DIR=public/quakes node scripts/quakes/fires.mjs` (outputs are git-ignored). `land.json` and `plates.json` beside
the page are static.
