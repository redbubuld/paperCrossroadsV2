import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGpx, trackPosition, gpxGeoJSON, isGpxText } from '../js/calc/gpx.js';

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<!-- export Garmin -->
<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name><![CDATA[Boucle du Vercors & lac]]></name></metadata>
  <wpt lat="45.0010" lon="5.5000"><name>Refuge</name></wpt>
  <trk><name>Trace</name>
    <trkseg>
      <trkpt lat="45.0000" lon="5.5000"><ele>1000</ele></trkpt>
      <trkpt lat="45.0090" lon="5.5000"><ele>1050.5</ele></trkpt>
      <trkpt lat='45.0090' lon='5.5127'><ele>1040</ele></trkpt>
    </trkseg>
  </trk>
</gpx>`;

test('GPX : nom, segments, points d’intérêt, distance, dénivelé, emprise', () => {
  const g = parseGpx(SAMPLE);
  assert.equal(g.name, 'Boucle du Vercors & lac');
  assert.equal(g.segments.length, 1);
  assert.equal(g.segments[0].length, 3);
  assert.deepEqual(g.segments[0][1], [5.5, 45.009, 1050.5]);
  assert.deepEqual(g.waypoints, [{ lon: 5.5, lat: 45.001, name: 'Refuge' }]);
  // 0,009° de latitude ≈ 1000,8 m, puis 0,0127° de longitude à 45° ≈ 998 m
  assert.ok(Math.abs(g.distance - 1999) < 5, `distance ${g.distance}`);
  assert.equal(g.ascent, 51);
  assert.deepEqual(g.bbox, [5.5, 45, 5.5127, 45.009]);
});

test('GPX : itinéraire (rte), préfixes d’espace de noms, points auto-fermés', () => {
  const g = parseGpx('<gpx:gpx xmlns:gpx="x"><gpx:rte><gpx:rtept lat="50" lon="4"/><gpx:rtept lat="50.01" lon="4"/></gpx:rte></gpx:gpx>');
  assert.equal(g.segments.length, 1);
  assert.equal(g.segments[0].length, 2);
  assert.equal(g.ascent, null);
});

test('GPX : fichier vide ou autre format refusé', () => {
  assert.throws(() => parseGpx('<html><body>Page</body></html>'), /pas un tracé GPX/);
  assert.throws(() => parseGpx('<gpx><trk></trk></gpx>'), /aucun tracé/);
  assert.equal(isGpxText('<?xml version="1.0"?><gpx>'), true);
});

test('Position sur le tracé : distance au tracé et distance restante', () => {
  const g = parseGpx(SAMPLE);
  // au milieu du premier tronçon, 100 m à l'ouest
  const p = trackPosition(g, 5.5 - 100 / (111195 * Math.cos(45.0045 * Math.PI / 180)), 45.0045);
  assert.ok(Math.abs(p.meters - 100) < 2, `écart ${p.meters}`);
  assert.ok(Math.abs(p.remaining - (g.distance - 500)) < 5, `reste ${p.remaining}`);
  assert.ok(trackPosition(g, 5.5127, 45.009).remaining < 1);
});

test('GeoJSON : ligne, départ, arrivée, point d’intérêt', () => {
  const kinds = gpxGeoJSON(parseGpx(SAMPLE)).features.map((f) => f.properties.kind);
  assert.deepEqual(kinds, ['line', 'start', 'end', 'wpt']);
});

test('GPX : type des points d’intérêt relu', () => {
  const g = parseGpx('<gpx><wpt lat="50" lon="4"><name>Eau</name><type>eau</type></wpt></gpx>');
  assert.deepEqual(g.waypoints, [{ lon: 4, lat: 50, name: 'Eau', type: 'eau' }]);
});
