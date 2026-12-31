---
name: New Year Tracker
description: A night map and a local countdown share a radio dial for browsing midnights.
colors:
  ink: "#081918"
  ocean: "#0a2425"
  land: "#26534e"
  coast: "#78a999"
  border: "#5f9186"
  panel: "#142f2b"
  line: "#29413d"
  ivory: "#f8f5e9"
  muted: "#a7bfb7"
  amber: "#ffbb55"
  mint: "#8ee4c9"
  deep-teal: "#12362c"
  peach: "#ffce96"
typography:
  countdown:
    fontFamily: "Barlow Condensed, sans-serif"
    fontSize: "min(7vw, 6rem)"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.035em"
  location:
    fontFamily: "Space Grotesk Variable, sans-serif"
    fontSize: "2.05rem"
    fontWeight: 740
    lineHeight: 1.2
    letterSpacing: "-0.03em"
  section:
    fontFamily: "Space Grotesk Variable, sans-serif"
    fontSize: "1.35rem"
    fontWeight: 700
    letterSpacing: "-0.03em"
  body:
    fontFamily: "Space Grotesk Variable, sans-serif"
    fontSize: "1rem"
    fontWeight: 550
  navigation:
    fontFamily: "Space Grotesk Variable, sans-serif"
    fontSize: "0.9rem"
    fontWeight: 700
  detail:
    fontFamily: "Space Grotesk Variable, sans-serif"
    fontSize: "0.85rem"
    fontWeight: 550
    lineHeight: 1.55
rounded:
  flag: "4px"
  field: "6px"
  stop: "6px"
  panel: "16px"
  live: "20px"
  controls: "7px"
  circle: "50%"
spacing:
  icon: "8px"
  filters: "12px"
  row-gap: "15px"
  row-inset: "17px"
  columns: "36px"
components:
  countdown:
    typography: "{typography.countdown}"
    textColor: "{colors.amber}"
  view:
    typography: "{typography.navigation}"
    textColor: "#b9cbc4"
    height: "100%"
    padding: "0 14px"
  view-selected:
    textColor: "{colors.amber}"
  zone-toggle:
    typography: "{typography.navigation}"
    rounded: "{rounded.field}"
    height: "39px"
    padding: "0 12px"
  zone-panel:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.panel}"
    padding: "18px"
  live:
    backgroundColor: "{colors.deep-teal}"
    textColor: "{colors.mint}"
    rounded: "{rounded.live}"
    height: "35px"
    padding: "0 12px"
  arrow:
    backgroundColor: "#102925"
    rounded: "{rounded.circle}"
    size: "42px"
  stop:
    rounded: "{rounded.stop}"
    padding: "14px 0 16px"
  stop-selected:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.ink}"
  map-controls:
    backgroundColor: "#102c29"
    rounded: "{rounded.controls}"
  marker-label:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.ink}"
    rounded: "{rounded.flag}"
    padding: "7px 14px"
  search:
    backgroundColor: "#102925"
    rounded: "{rounded.field}"
    height: "50px"
    padding: "0 15px"
  place-row:
    padding: "17px 0"
    width: "100%"
---
# Design System: New Year Tracker

## Overview

**Creative North Star: "World service radio dial"**

The clock holds still while the world slides underneath it. The amber countdown, city label and selected time show the same midnight in three places. Smaller golden dots mark neighbours that celebrate alongside the selected city.

Fine ticks carry the rhythm of the dial across the full strip. The map fades into the dark green page. Flags and aligned times carry the same reading order into country lookup.

**Key Characteristics:**

- A continuous night map with a fixed countdown.
- Condensed figures above a calibrated strip of local times.
- Amber selection and mint live status.

## Colors

Warm light draws attention to one time and place against a field of dark greens.

### Primary

- **Amber** connects the countdown, active view underline, city label and selected stop. It also marks text selection, the caret and focused filters.

### Secondary

- **Mint** on **Deep Teal** identifies the live control. A related mint check marks a completed midnight.
- **Peach** outlines keyboard focus against both the page and controls.

### Neutral

- **Ink** fills the page. **Panel** lifts the time zone menu. **Line** separates rows.
- **Ivory** carries primary names. **Muted** carries city details, dates and offsets.
- **Ocean** and **Land** form the map base. **Coast** traces shorelines and **Border** draws the quieter inland divisions.

**The Selection Rule.** Keep the active view, map label and selected midnight amber even when the user browses away from live time.

## Typography

Barlow Condensed gives the countdown a narrow, steady rhythm. Space Grotesk Variable carries the remaining text, including the clock separators and units. Both fall back to sans-serif.

### Hierarchy

- **Countdown** uses tabular figures with uppercase unit labels below. The figures scale to 7.7vw at 1150px and below, then use min(16vw, 4rem) at 740px and below. Four units and three-digit days use a compact scale.
- **Location** pairs a flag with a bold city and lighter country. Names longer than 23 characters use a smaller style.
- **Section** introduces the group sharing a midnight. The Countries page title sits higher in the hierarchy at 2.2rem.
- **Body and detail** pair a bold country with a quieter line of cities. Navigation labels use the same family with a firmer weight.

**The Stable Clock Rule.** Use tabular numerals and fixed-width unit groups so each tick leaves the labels and separators in place.

## Layout

The map spans the viewport. A dark fade protects the fixed countdown on the left, with the selected location in the right half. The timeline and grouped places share 90% of the viewport up to 1160px. Country lookup uses the same proportion up to 850px. The 72px desktop header centres navigation between two equal columns.

The timeline displays nine stops, then seven at 1150px, five at 890px and three at 740px. Grouped places step from three columns to two at 890px and one at 740px. At 740px navigation moves to a full second row, the countdown moves above the map and country rows drop the UTC offset to keep the time visible.

Use 8px between button icons and labels, 12px between desktop filters and 36px between desktop place columns. Rows use 17px above and below their contents.

## Elevation & Depth

The scene fades into the header and page. Rows sit directly on ink with fine dividers. Concentric translucent rings locate the selected city.

**Shadow Vocabulary**

- The floating menu uses `0 15px 40px #0007`.
- The selected city label uses `0 4px 16px #04161473`.
- Countdown labels use `0 1px 5px #081918` at 480px and below.

## Shapes

A 3px underline marks the active view. Search, sort, zone picker and the selected stop share a 6px radius. Leave a 6px gap between neighbouring stop fills. Keep the arrows circular and the live status pill-shaped. Fine 1px borders divide rows and map controls.

## Components

**View switch and zone picker.** Two flat buttons share the header. The active choice keeps its amber underline on hover. At 740px and below, hide the globe icon and keep the local clock visible. The zone button opens a right-aligned panel with an inset search field and scrollable choices. Hover adds a translucent wash to buttons and options. Escape closes the picker.

**Countdown.** Centre the numbers within the readout in 1.39em groups. Widen the first group to 1.85em for three-digit days. Replace the figures with a greeting at midnight and show the arrival status after one minute.

**World map.** Drag right for later midnights in the overview. Keep gold markers at their geographic coordinates, even where neighbouring time zones overlap in longitude. Give the active label priority and hide nearby labels when they would overlap. Stack zoom and reset controls along the right edge. On the focused map, use plus and minus to zoom and 0 or Escape to reset. Zooming in allows free panning.

**Timeline.** Stack local time, tick, flag and city. Increase the selected tick from 19px to 24px and add a triangular pointer. Dim elapsed stops, give hovered stops a dark green fill and centre the chosen time on release. Disable end arrows at 34% opacity. The live control stays legible when disabled and brightens on hover when available. Back to live resumes automatic tracking.

**Country lookup.** Keep the search and sort controls together in a sticky row. Both gain an amber border and 1px outline on focus within. Show a clear action for a populated search and an empty result. Country rows use a leading flag, wrapping city text and right-aligned time over date. A hover wash identifies clickable rows. Selecting a row opens its midnight on the map.

**Interaction.** Buttons press to 80% opacity when enabled. Keyboard focus uses a 3px peach outline with 3px offset, inset on timeline stops and the map. Buttons transition over 160ms, stops over 200ms and the map follows the fractional scroll position between stops. Reduced motion disables CSS transitions, animations and smooth scrolling.

**Shared selection.** Drag the strip left to advance. Right and Up move forward, Left and Down move back, and Home and End reach the first and last stops. These keys work on both the map and strip. Activating the current stop without a country highlight scrolls to the places sharing that midnight.

## Do's and Don'ts

### Do:

- **Do** keep the selected stop centred, including the first and last midnight.
- **Do** keep the time and date aligned when a city list wraps.

### Don't:

- **Don't** place geographic labels behind the clock.
- **Don't** carry the floating menu shadow into the country rows.
