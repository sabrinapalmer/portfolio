# sabrinapalmer.com

Portfolio site (React + Vite + Tailwind), deployed on Vercel from `master`.

## Pages

| Path | What it is | Source |
| --- | --- | --- |
| `/` | Home: intro, main nav, quick links | `src/pages/Home.tsx` |
| `/experience` | Work history | `src/pages/Experience.tsx` |
| `/projects` | Websites, apps, tools and games, grouped by type | `src/pages/Projects.tsx` |
| `/art` | Film photography gallery and booking links | `src/pages/Art.tsx` |
| `/contact` | Contact form (EmailJS) | `src/pages/Contact.tsx` |
| `/portraits` | SMP Photography: beach, family and dog sessions | `public/portraits.html` |
| `/listings` | SMP Photography: Airbnb and real estate photos | `public/listings.html` |
| `/musicanalyst` | Music Analyst (Spotify export dashboard) | `public/musicanalyst.html` |
| `/networth` | Net Worth Ledger | `public/networth/index.html` |
| `/workout` | Workout planner | `public/workout/index.html` |
| `/quakes` | A Year of Earthquakes (data visualization) | `public/quakes/index.html` |
| `/map` | Redirects to brinamaps.com | `vercel.json` |

BrinaMaps lives in `brinamaps/` and `ios-app/` and deploys as its own Vercel project at brinamaps.com.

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

`/quakes` reads `/quakes/data.json`, which `vercel.json` proxies from the `quakes-data` branch. That branch is
rebuilt daily by `.github/workflows/quakes.yml`, which runs `scripts/quakes/build.mjs` (the last 365 days of
magnitude 2.5+ earthquakes from the USGS catalog, packed as integer arrays, ~0.8 MB) and force-pushes it as a single
commit, so the repo doesn't grow. Run it by hand from the Actions tab, or locally with `node scripts/quakes/build.mjs`
(writes `public/quakes/data.json`, which is git-ignored). `land.json` and `plates.json` beside the page are static.
