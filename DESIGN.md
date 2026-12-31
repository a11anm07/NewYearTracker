---
name: New Year Tracker
description: A local clock and a midnight timeline framed by an illustrated harbour.
colors:
  ink: "#091433"
  sky: "#051335"
  panel: "#152345"
  line: "#263351"
  snow: "#f6f8ff"
  muted: "#adbbd9"
  lavender: "#c6beff"
  mint: "#8ee4c9"
  deep-teal: "#163549"
  peach: "#ffce96"
typography:
  countdown:
    fontFamily: "Manrope Variable, sans-serif"
    fontSize: "5.5rem"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.035em"
  location:
    fontFamily: "Manrope Variable, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 740
    lineHeight: 1.2
    letterSpacing: "-0.03em"
  section:
    fontFamily: "Manrope Variable, sans-serif"
    fontSize: "1.35rem"
    fontWeight: 700
    letterSpacing: "-0.03em"
  body:
    fontFamily: "Manrope Variable, sans-serif"
    fontSize: "1rem"
    fontWeight: 550
  navigation:
    fontFamily: "Manrope Variable, sans-serif"
    fontSize: "0.9rem"
    fontWeight: 700
  detail:
    fontFamily: "Manrope Variable, sans-serif"
    fontSize: "0.85rem"
    fontWeight: 550
    lineHeight: 1.55
rounded:
  flag: "4px"
  field: "13px"
  stop: "15px"
  panel: "16px"
  live: "20px"
  view: "22px"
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
    textColor: "{colors.snow}"
  view:
    typography: "{typography.navigation}"
    rounded: "{rounded.view}"
    height: "39px"
    padding: "0 20px"
  view-selected:
    backgroundColor: "{colors.lavender}"
    textColor: "#191842"
  zone-toggle:
    typography: "{typography.navigation}"
    rounded: "{rounded.view}"
    height: "39px"
    padding: "0 8px"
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
    backgroundColor: "#111f40"
    rounded: "{rounded.circle}"
    size: "42px"
  stop:
    rounded: "{rounded.stop}"
    padding: "14px 0 16px"
  stop-selected:
    backgroundColor: "{colors.lavender}"
    textColor: "#171c47"
  search:
    backgroundColor: "#101e3f"
    rounded: "{rounded.field}"
    height: "50px"
    padding: "0 15px"
  place-row:
    padding: "17px 0"
    width: "100%"
---
# Design System: New Year Tracker

## Overview

**Creative North Star: "Fireworks over the bay"**

The brightest bursts sit either side of the clock. A dark patch of sky keeps the changing figures readable, while the lights along the water draw the eye down to the timeline.

Below the skyline, the scene gives way to a quiet blue surface. Flags and aligned times carry the same visual language into the country list. A small gold firework and lavender stars in the header keep the connection visible there.

**Key Characteristics:**

- A continuous horizon with open sky behind the countdown.
- Tabular figures and consistent flag positions.
- Lavender selection and mint live status.

## Colors

Warm light belongs to the illustration and keyboard focus. Cool accents distinguish the states of the clock.

### Primary

- **Lavender** fills the selected view and midnight, and marks text selection and field focus.

### Secondary

- **Mint** on **Deep Teal** identifies the live control. A related mint check marks a completed midnight.
- **Peach** outlines keyboard focus against both the page and controls.

### Neutral

- **Sky** joins the header to the illustration. **Ink** continues below the water.
- **Panel** lifts the time zone menu. **Line** separates rows.
- **Snow** carries the figures and primary names. **Muted** carries city details, dates and offsets.

**The Selection Rule.** Keep the selected view and midnight lavender even when the user browses away from live time.

## Typography

Manrope Variable falls back to sans-serif across the interface. The scale follows the task, with a large jump from the location to the countdown and small steps between list labels.

### Hierarchy

- **Countdown** uses medium-weight tabular figures. Each unit sits below its own value. The default size grows to 6rem on wide screens and steps down to 3rem at the narrowest width. Four units and three-digit days have separate compact sizes.
- **Location** pairs the flag with a balanced heading. Names longer than 23 characters use a smaller style.
- **Section** introduces the group sharing a midnight. The Countries page title sits higher in the hierarchy at 2.2rem.
- **Body and detail** pair a bold country with a quieter line of cities. Navigation labels use the same family with a firmer weight.

**The Stable Clock Rule.** Use tabular numerals and fixed-width unit groups so each tick leaves the labels and separators in place.

## Layout

The full-width bay surrounds a centred column. The timeline and grouped places share 90% of the viewport up to 1160px. Country lookup uses the same proportion up to 850px. The desktop header centres navigation between two equal columns.

The timeline displays nine stops, then seven at 1150px, five at 890px and three at 740px. Grouped places step from three columns to two at 890px and one at 740px. At 740px navigation moves to a full second row, and country rows drop the UTC offset to keep the time visible. At 480px the artwork occupies the lower 61% of a 345px scene.

Use 8px between button icons and labels, 12px between desktop filters and 36px between desktop place columns. Rows use 17px above and below their contents.

## Elevation & Depth

The scene fades into the header and page. Rows sit directly on ink with fine dividers. The time zone menu casts the only panel shadow.

**Shadow Vocabulary**

- The floating menu uses `0 15px 40px #0007`.
- Countdown labels use `0 1px 5px #081533` at 480px and below where the artwork approaches the text.

## Shapes

Round navigation ends and circular arrows distinguish controls from rectangular flags. The selected stop has a 15px radius and leaves a 6px gap between neighbouring fills. A continuous 1px line links the stop markers. Search and sort share a 13px radius and 1px border.

## Components

**View switch and zone picker.** The two views share a padded blue track. The active choice keeps its fill on hover. The zone button opens a right-aligned panel with an inset search field and scrollable choices. Hover adds a translucent wash to unselected buttons and options.

**Countdown.** Centre the numbers over the water in 1.79em groups. Widen the first group to 2.4em for three-digit days. Replace the figures with a greeting at midnight.

**Timeline.** Stack local time, marker, flag and city. Increase the selected marker from 7px to 10px. Dim elapsed stops, give hovered stops a blue fill and centre the chosen time on release. Disable end arrows at 34% opacity. The live control stays legible when disabled and brightens on hover when available.

**Country lookup.** Keep the search and sort controls together in a sticky row. Both gain a lavender border and 1px outline on focus within. Show a clear action for a populated search and an empty result. Country rows use a leading flag, wrapping city text and right-aligned time over date. A hover wash identifies clickable rows.

**Interaction.** Buttons press to 80% opacity when enabled. Keyboard focus uses a 3px peach outline with 3px offset, inset on timeline stops. Buttons transition over 160ms, stops over 200ms and the location enters over 240ms. Reduced motion disables CSS transitions and animations.

## Do's and Don'ts

### Do:

- **Do** keep the selected stop centred, including the first and last midnight.
- **Do** keep the time and date aligned when a city list wraps.

### Don't:

- **Don't** place bright firework centres behind the clock.
- **Don't** carry the floating menu shadow into the country rows.
