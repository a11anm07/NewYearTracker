// Natural Earth 1:50m geography in the same plate carrée projection as Black Marble.
// Generate once outside the app bundle. D3 clips polygons at the antimeridian.
import atlas from 'world-atlas/countries-50m.json' with { type: 'json' }
import { feature, mesh } from 'topojson-client'
import { geoEquirectangular, geoPath } from 'd3-geo'
import { writeFileSync } from 'node:fs'

const projection = geoEquirectangular()
  .translate([3600, 1800])
  .scale(3600 / Math.PI)
const draw = geoPath(projection).digits(0)
const land = feature(atlas, atlas.objects.land)
const borders = mesh(atlas, atlas.objects.countries, (a, b) => a !== b)
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 7200 3600">
<path fill="#27386b" stroke="#7389be" stroke-width=".65" vector-effect="non-scaling-stroke" stroke-linejoin="round" d="${draw(land)}"/>
<path fill="none" stroke="#8196c9" stroke-opacity=".65" stroke-width=".55" vector-effect="non-scaling-stroke" d="${draw(borders)}"/>
</svg>`
writeFileSync(new URL('../src/images/world.svg', import.meta.url), svg)
