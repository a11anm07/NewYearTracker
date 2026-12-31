# New Year Tracker

Follow New Year around the world in a responsive TypeScript and React app. The tracker opens on the next midnight, using the device clock and time zone. All assets and schedule data are served locally.

## Use the tracker

- **Timeline** follows the next group of places to enter the new year. Drag, swipe, scroll horizontally or use the arrows to browse. When the strip has focus, use the arrow keys, Home or End. Select **Back to live** to resume tracking.
- Each stop represents one instant. The heading gives an example place, and the list below shows all the countries and territories sharing that midnight. The UTC offset describes the destination. The times on the strip follow the display zone.
- **Countries** searches country names and the cities or regions in the time-zone database. Sort by name or arrival time. A country with multiple midnights has a row for each one. Select a row to open it on the timeline.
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

On a system with Python 3.9+ and an updated IANA installation containing `zone.tab` and `tzdata.zi`, run `npm run update-zones`, inspect changes to `data/zones.json`, run both test suites and rebuild. The country list follows IANA region assignments. City search covers the representative locations for these zones.

## Assets

The bay is an original generated illustration. Its prompt is saved alongside the WebP source. Manrope, Lucide and flag-icons are bundled with the app. See [third-party notices](public/third-party-notices.txt) for licenses.
