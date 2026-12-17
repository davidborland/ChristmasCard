// Builds ../countries.json from Natural Earth (public domain) 1:50m data.
//
// Usage (from any scratch directory):
//   npm i d3-geo
//   curl -LO https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@master/geojson/ne_50m_admin_0_countries.geojson
//   curl -LO https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@master/geojson/ne_50m_admin_0_map_subunits.geojson
//   node /path/to/2026/tools/build-countries.mjs . /path/to/2026/countries.json
//
// Output:
//   countries: [{ name, aliases, lon, lat }]  -- every guessable place (label point used as its centre)
//   shapes:    { name: GeoJSON geometry }     -- outlines for the answer countries only

import fs from 'fs';
import path from 'path';
import { geoArea, geoCentroid } from 'd3-geo';

const [srcDir = '.', outFile = 'countries.json'] = process.argv.slice(2);
const read = f => JSON.parse(fs.readFileSync(path.join(srcDir, f)));

const countries = read('ne_50m_admin_0_countries.geojson').features;
const subunits = read('ne_50m_admin_0_map_subunits.geojson').features;

// Answer countries, with an optional [west, south, east, north] box used to drop far-flung
// territories (Alaska/Hawaii, French Guiana, the Canaries...) so the outline is recognisable.
const answers = {
  'United States': [-125, 24, -66, 50],
  'Scotland': null,
  'England': null,
  'Spain': [-10, 35, 5, 44.5],
  'Greece': null,
  'Switzerland': null,
  'France': [-6, 41, 10, 52]
};

// Friendlier display names for some Natural Earth long names
const renames = {
  'Dem. Rep. Korea': 'North Korea',
  'Republic of Korea': 'South Korea',
  'Russian Federation': 'Russia',
  'Lao PDR': 'Laos',
  'Brunei Darussalam': 'Brunei',
  'Kingdom of eSwatini': 'Eswatini',
  'Republic of Cabo Verde': 'Cabo Verde',
  'Falkland Islands / Malvinas': 'Falkland Islands',
  'Federated States of Micronesia': 'Micronesia',
  'Heard I. and McDonald Islands': 'Heard and McDonald Islands'
};

// Extra names people might type
const aliases = {
  'United States': ['USA', 'US', 'America', 'United States of America'],
  'United Kingdom': ['UK', 'Great Britain', 'Britain'],
  'Netherlands': ['Holland'],
  'Czech Republic': ['Czechia'],
  'Turkey': ['Türkiye'],
  'Myanmar': ['Burma'],
  "Côte d'Ivoire": ['Ivory Coast'],
  'Eswatini': ['Swaziland'],
  'Cabo Verde': ['Cape Verde'],
  'Democratic Republic of the Congo': ['DRC'],
  'Northern Ireland': ['N. Ireland']
};

const skip = new Set(['Siachen Glacier', 'Ashmore and Cartier Islands', 'Indian Ocean Territories', 'Antarctica']);

const round = x => Math.round(x * 1000) / 1000;

const places = [];
const features = {};

for (const f of countries) {
  const p = f.properties;
  const name = renames[p.NAME_LONG] || p.NAME_LONG;
  if (skip.has(name)) continue;
  places.push({ name, lon: p.LABEL_X, lat: p.LABEL_Y });
  features[name] = f;
}

// UK constituent countries from the subunit layer
for (const f of subunits) {
  const p = f.properties;
  if (p.ADMIN !== 'United Kingdom') continue;
  const name = p.NAME === 'N. Ireland' ? 'Northern Ireland' : p.NAME;
  places.push({ name, lon: p.LABEL_X, lat: p.LABEL_Y });
  features[name] = f;
}

for (const place of places) {
  const a = aliases[place.name];
  if (a) place.aliases = a;
  place.lon = round(place.lon);
  place.lat = round(place.lat);
}
places.sort((a, b) => a.name.localeCompare(b.name));

// Shapes
const shapes = {};
for (const [name, box] of Object.entries(answers)) {
  const f = features[name];
  if (!f) throw new Error(`Missing feature for ${ name }`);

  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;

  const kept = polys
    .filter(poly => {
      if (!box) return true;
      const [x, y] = geoCentroid({ type: 'Polygon', coordinates: poly });
      return x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3];
    })
    .map(poly => {
      let rings = poly.map(ring => ring.map(([x, y]) => [round(x), round(y)]));
      // d3 expects clockwise exterior rings; flip anything that would cover the rest of the globe
      if (geoArea({ type: 'Polygon', coordinates: rings }) > 2 * Math.PI) {
        rings = rings.map(ring => ring.slice().reverse());
      }
      return rings;
    });

  shapes[name] = { type: 'MultiPolygon', coordinates: kept };
}

fs.writeFileSync(outFile, JSON.stringify({ countries: places, shapes }));
console.log(`Wrote ${ places.length } places and ${ Object.keys(shapes).length } shapes to ${ outFile }`);
