# New Year Tracker

Follow New Year around the world in a responsive TypeScript and React app. The tracker opens on the next midnight, using the device clock and time zone. All assets and schedule data are served locally.

Live site: https://newyeartracker.max-allanfitzgerald.co.uk/

## Use the tracker

- **World map** moves with your finger or mouse. Drag right to follow later midnights westward or left to revisit earlier ones. The gold label identifies the selected place. Smaller gold dots mark other reference locations sharing that midnight. Nearby labels provide context.
- **Zoom** using the map buttons, Ctrl/⌘ + scroll, double-click or a two-finger pinch. While zoomed, drag to pan across cities sharing the selected midnight. Reset the map or choose another stop to resume sliding. With the map focused, use `+` and `-` to zoom and `0` or Escape to reset.
- **Timeline** follows the next group of places to enter the new year. Drag, swipe, scroll horizontally or use the arrows to browse. When the map or strip has focus, use the arrow keys, Home or End. Select **Back to live** to resume tracking.
- Each stop represents one instant. The heading gives an example place, and the list below shows all the countries and territories sharing that midnight. The UTC offset describes the destination. The times on the strip follow the display zone.
- **Countries** searches country names and the cities or regions in the time-zone database. Sort by name or arrival time. A country with multiple midnights has a row for each one. Select a row to open it on the timeline.
- In **Countries**, select the star on the right of a row to save its first city, or search for a specific town or city and star its match. For a missing town, enter its name, choose **Add it manually** and select the country and time zone. Open **Favorites** to see saved places in arrival order or remove them.
- Select **Enable alerts** in Favorites and allow desktop notifications. Keep the tracker open in a supported browser on HTTPS or localhost with the device awake. Each saved place triggers an alert at its local January 1 midnight, independent of the display zone. Background throttling can delay alerts. After a pause of five minutes or more past midnight the tracker skips stale alerts. Favorites and alert preferences are stored in this browser.
- The globe menu changes the display zone for the session. Reloading restores the device zone.

## Development

Use Node.js 24 or newer and npm.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. Run `npm run build` to type-check and produce a static site in `dist/`. Use `npm run preview` to serve that build locally. No API keys or backend are required.

## Tests

```sh
npm test
npx playwright install chromium --only-shell
npm run test:e2e
```

The browser tests run the production build on port 4173. They cover desktop and phone layouts with a controlled clock, including a live midnight, navigation, search, and time-zone changes.

## Schedule data

[The IANA Time Zone Database](https://www.iana.org/time-zones) supplies the public-domain country and time-zone mapping. The bundled 2026f snapshot uses the 418 entries in `zone.tab` across 247 country and territory codes. The tracker also includes the uninhabited Baker and Howland Islands at UTC−12. The [2027 order of arrival](https://www.timeanddate.com/counters/firstnewyear.html) starts at Kiritimati at 10:00 UTC on 31 December and ends 26 hours later. The app shows each arrival for one minute, then advances. After the final minute the tracker switches to the next year.

Offsets are calculated at local midnight on 1 January for 2027–2036, including seasonal rules. Later years use browser time-zone data where supported. The device supplies the current time and display-zone formatting. Time-zone legislation can change, so refresh the snapshot before each New Year.

On a system with Python 3.9+ and an updated IANA installation containing `zone.tab` and `tzdata.zi`, run `npm run update-zones`, inspect changes to `data/zones.json` and `data/coordinates.json`, run both test suites and rebuild. The country list follows IANA region assignments. City search covers the representative locations for these zones.

## Assets

The scene follows [Yr’s Sky view](https://hjelp.yr.no/hc/no/articles/115005325129-Hvordan-fungerer-v%C3%A6rvisualiseringen). The map and time strip share a continuous scroll position while the countdown stays in place. The strip spaces stops evenly, including half-hour and quarter-hour offsets. Selecting a time highlights representative points. The map draws country borders and leaves time-zone boundaries unmarked.

[Earth at Night](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/) is NASA’s 2016 Black Marble composite. City lights are background geography, independent of the live schedule. The reference coordinates come from IANA’s `zone.tab`, with Baker Island added for the final stop. Coastlines and national boundaries come from [Natural Earth](https://www.naturalearthdata.com/) via [world-atlas](https://github.com/topojson/world-atlas). Run `npm run build-map` to regenerate the vector atlas using D3’s equirectangular projection. The map wraps at the date line and uses no external tile service.

The zoom view loads a local selection of cities and towns from [GeoNames](https://www.geonames.org/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Labels use each zone’s offset at New Year and appear as space allows. Run `npm run update-cities` after refreshing the time zones to regenerate the selection from the cities500 extract. This downloads the source archive. To use a local copy, run `npm run update-cities -- /path/to/cities500.zip`.

Space Grotesk, Barlow Condensed, Lucide and flag-icons are bundled with the app. See [third-party notices](public/third-party-notices.txt) for licenses.
