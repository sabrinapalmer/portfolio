# BrinaMaps

Free turn-by-turn directions with no ads, no account and no tracking, live at [brinamaps.com](https://brinamaps.com)
and as an iPhone app (`ios-app/`). Built and run by Sabrina Palmer.

## What it does better

- **Mexico.** One route server covers the whole US and Mexico, so a trip from California into Baja or across Texas
  into northern Mexico is one route. The place list includes Baja on its own, and when the open map data has no name
  for a place (a restaurant at "km 43" on a Baja highway), search falls back to TomTom. The app runs in English or
  Spanish (Mexico), with spoken directions in either.
- **The border crossing.** Live US–Mexico border waits for each crossing into the US, by lane (Regular, Ready Lane,
  SENTRI), from US Customs and Border Protection. The wait for your lane is added to the route's time, the route takes
  you into that lane's line, and the app compares nearby crossings and points out a quicker one. The route server
  records the waits every 15 minutes, so when planning, the app shows the usual wait for the next 8 hours and can
  suggest a later start. The last waits are kept on the phone for when there is no signal near the border.
- **Tolls.** Toll-free route options, and toll booths from OpenStreetMap so the map tells a toll road from the stretches
  where you actually pay.
- **Hazards.** Current US wildfire perimeters (NIFC) and satellite heat spots (NASA FIRMS) where the US fire service has
  no data, such as Mexico and Canada.
- Stops along the way, places along the route, meet in the middle, maps that work offline, and "Add hours" reports
  that become OpenStreetMap notes.
- **Premium** adds live traffic (TomTom), as a monthly or yearly App Store subscription checked on the server.

## How it is built

| Part | What it is | Where |
| --- | --- | --- |
| Map page | One page served at `/map`, used by the website and by the iPhone app | `public/map/index.html` |
| Server functions | Vercel edge functions that keep keys on the server, check callers and cache answers at the edge | `api/` |
| Route server | Self-hosted Valhalla on a DigitalOcean server (Ubuntu, Docker, Caddy): one router per region (California + Mexico, Texas, Illinois) and one for the whole US + Mexico, behind Caddy with a key | `../scripts/router/` |
| Place search | BrinaMaps' own place list from Overture Maps and OpenStreetMap, served from the route server (search, nearby, along the route, offline map squares), so search does not run on paid lookups | `../scripts/places/`, `api/places.js` |
| Fallback | Geoapify for search and for trips no region covers | `api/geo.js` |
| iPhone app | Capacitor shell with native location, voice, keep-awake, Live Activities and in-app purchases | `../ios-app/` |

Scheduled jobs (`.github/workflows/`):

- **Router data:** routing data rebuilt from OpenStreetMap one region per run, each region on its own day of the month.
  The server picks up each new build within the hour and swaps in one region at a time, so live routes keep working.
- **Places:** the place list rebuilt monthly, one region at a time, and swapped in by the server.
- **Warm hazard data:** every hour, fire, heat and border-wait data across the covered area is fetched ahead of time,
  so no one planning a route waits on those services.
- **Toll booths:** refreshed weekly.

Problem reports from the app (script errors, failed searches or routes, with nothing about the person) are kept 30
days on the route server.

## Status

- Website: live at brinamaps.com.
- iPhone app: built and run on an iPhone, and submitted to the App Store. Not on the App Store yet.
- CarPlay: code in place, switched off until Apple grants the CarPlay navigation entitlement (see `ios-app/README.md`).

## Deploy

Its own Vercel project, serving `public/` with the functions in `api/`. Keys (`GEOAPIFY_KEY`, `TOMTOM_KEY`,
`VALHALLA_URL`, `VALHALLA_KEY`, `NASA_KEY`) are set in the Vercel project settings.
