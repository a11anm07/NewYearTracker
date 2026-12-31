<div align="center">

<img src="public/mark.svg" alt="New Year Tracker logo" width="56" height="56" />

# New Year Tracker

Follow New Year's midnight around the world on a live map and timeline, using your device clock and time zone.

<p>
  <a href="https://newyeartracker.max-allanfitzgerald.co.uk/"><img src="https://img.shields.io/badge/Live_site-newyeartracker.max--allanfitzgerald.co.uk-ffbb55?style=flat-square&labelColor=111e1d" alt="Live site" /></a>
  <img src="https://img.shields.io/badge/React-19-1f3a37?style=flat-square&labelColor=111e1d" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-static_build-1f3a37?style=flat-square&labelColor=111e1d" alt="TypeScript static build" />
  <img src="https://img.shields.io/badge/IANA_tzdb-2026f-1f3a37?style=flat-square&labelColor=111e1d" alt="IANA tzdb 2026f" />
</p>

<p>
  <a href="https://newyeartracker.max-allanfitzgerald.co.uk/">Open the app</a> ·
  <a href="#features">Features</a> ·
  <a href="#controls">Controls</a> ·
  <a href="#development">Development</a> ·
  <a href="#data-and-assets">Data and assets</a>
</p>

</div>

<table>
  <tr>
    <td width="76%" valign="top">
      <img src="docs/desktop.png" alt="New Year Tracker desktop timeline showing Dhaka, Bangladesh two minutes before midnight with the interactive world map and scrolling strip" />
    </td>
    <td width="24%" valign="top">
      <img src="docs/mobile.png" alt="New Year Tracker phone layout showing the countdown, map, and timeline strip" />
    </td>
  </tr>
</table>

No API keys or backend are required. All map artwork, fonts, flags, and schedule data are bundled and served locally.

## Features

- **Live map and timeline** — Opens on the next midnight with a live countdown. The map and scrolling strip share one continuous position, spacing every offset evenly (including half-hour and quarter-hour zones). A gold label marks the selected place, smaller gold dots mark other reference locations sharing that midnight, and the list below shows every country and territory arriving together.
- **Display time zone** — Times on the timeline strip follow your chosen display zone from the globe menu. UTC offsets describe the destination. Reloading restores your device's time zone.
- **Country and city search** — In **Countries**, search country names, cities, or regions from the time-zone database and sort by name or arrival time. Countries spanning multiple midnights get one row per arrival. Select a row to jump to that stop on the timeline.
- **Favorites** — Star a country row in **Countries** to save its first city, or search for a town or city and star its match. If a town is missing, enter its name, choose **Add it manually**, and pick its country and time zone. Open **Favorites** to view saved places in arrival order or remove them.
- **Desktop alerts** — Select **Enable alerts** in **Favorites** and allow browser notifications to get an alert at each saved place's local January 1 midnight, independent of your display zone. Keep the tracker open in a supported browser on HTTPS or `localhost` with the device awake. Background throttling can delay alerts; after a pause of five minutes or more past midnight, stale alerts are skipped. Favorites and alert preferences are stored in the browser.

## Controls

| Action | Mouse / Touch | Keyboard (map or strip focused) |
| --- | --- | --- |
| Browse midnights | Drag the map (right for later midnights westward, left for earlier ones), swipe or scroll the strip, or use the strip arrows | `←` `→` `↑` `↓`, `Home`, `End` |
| Zoom map | Map `+`/`−` buttons, `Ctrl`/`⌘` + scroll, double-click, or two-finger pinch | `+` / `=`, `−` |
| Pan while zoomed | Drag across cities sharing the selected midnight | — |
| Reset map zoom | Map reset button | `0` or `Esc` |
| Return to live | Select **Back to live** (or choose another stop after zooming to resume sliding) | — |

## Development

Requires Node.js 24 or newer and npm.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. `npm run build` type-checks and outputs a static site to `dist/`.

### Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the local Vite dev server |
| `npm run build` | Type-check with `tsc --noEmit` and build `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run unit tests for schedule and map logic |
| `npm run test:e2e` | Build and run Playwright tests on port `4173` |
| `npm run update-zones` | Refresh `data/zones.json` and `data/coordinates.json` (Python 3.9+ and IANA `zone.tab`/`tzdata.zi`) |
| `npm run build-map` | Regenerate the equirectangular vector map atlas in `src/images/world.bin` |
| `npm run update-cities` | Rebuild `data/cities.json` from GeoNames `cities500` (pass a local zip path to skip downloading) |

### Running tests

```sh
npm test
npx playwright install chromium --only-shell
npm run test:e2e
```

Playwright runs against the production build on port `4173` and tests desktop and phone layouts with a controlled clock, covering live midnight transitions, navigation, search, and time-zone switching.

## Data and assets

### Schedule data

- [IANA Time Zone Database](https://www.iana.org/time-zones) (`2026f` snapshot): 418 `zone.tab` entries across 247 country and territory codes, plus uninhabited Baker and Howland Islands at UTC−12.
- The [2027 order of arrival](https://www.timeanddate.com/counters/firstnewyear.html) starts at Kiritimati at 10:00 UTC on 31 December and ends 26 hours later. Each arrival stays on screen for one minute before advancing, and after the final minute the tracker moves to the next year.
- Offsets are calculated at local midnight on 1 January for 2027–2036, including seasonal rules. Later years use browser time-zone data where supported. Because time-zone laws change, refresh the snapshot before each New Year with `npm run update-zones`, review the diff in `data/zones.json` and `data/coordinates.json`, rerun both test suites, and rebuild.

### Map, cities, and bundled libraries

- Interaction inspired by [Yr's Sky view](https://hjelp.yr.no/hc/no/articles/115005325129-Hvordan-fungerer-v%C3%A6rvisualiseringen), pairing a continuous map and timeline scroll while keeping the countdown stationary. Country borders are drawn without time-zone boundary lines.
- Background imagery: [NASA Earth at Night](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/) (2016 Black Marble composite). City lights represent geography rather than the live schedule.
- Coastlines and borders: [Natural Earth](https://www.naturalearthdata.com/) via [world-atlas](https://github.com/topojson/world-atlas), projected with D3's equirectangular projection and wrapping at the date line without external map tiles.
- Zoom labels: local selection of 11,124 cities and towns across 392 time zones from [GeoNames](https://www.geonames.org/) (`cities500`), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Labels use each zone's New Year offset and appear as space allows. After refreshing time zones, run `npm run update-cities` (or `npm run update-cities -- /path/to/cities500.zip` to use a local archive).
- UI fonts and icons: Space Grotesk, Barlow Condensed, Lucide, and flag-icons, all bundled locally. Full license texts are in [public/third-party-notices.txt](public/third-party-notices.txt).
