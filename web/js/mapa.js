// Estilo oscuro del mapa, edificios 3D y capas de alojamientos.
import { expresionRampa } from './util.js';

const ESTILO_BASE = 'https://tiles.openfreemap.org/styles/positron';

// Colores del tema oscuro, por capa del estilo Positron (esquema OpenMapTiles).
const C = {
  tierra: '#0b1120',
  residencial: '#0d1526',
  parque: '#0d1f1d',
  bosque: '#0e211c',
  agua: '#0c2a4a',
  rio: '#12395f',
  viaMenor: '#18223a',
  viaMayor: '#223150',
  autovia: '#2b3c62',
  borde: '#0a0f1c',
  tren: '#1d2741',
  texto: '#7c8aa5',
  textoClaro: '#c3cde0',
  halo: '#070b14',
};

const COLORES_CAPA = {
  background: { 'background-color': C.tierra },
  park: { 'fill-color': C.parque },
  water: { 'fill-color': C.agua },
  landuse_residential: { 'fill-color': C.residencial },
  landcover_wood: { 'fill-color': C.bosque },
  waterway: { 'line-color': C.rio },
  tunnel_motorway_casing: { 'line-color': C.borde },
  tunnel_motorway_inner: { 'line-color': '#1a2540' },
  'aeroway-taxiway': { 'line-color': '#1a2238' },
  'aeroway-runway-casing': { 'line-color': '#1a2238' },
  'aeroway-area': { 'fill-color': '#111a2c' },
  'aeroway-runway': { 'line-color': '#1f2a44' },
  road_area_pier: { 'fill-color': '#141c30' },
  road_pier: { 'line-color': '#141c30' },
  highway_path: { 'line-color': '#141d33' },
  highway_minor: { 'line-color': C.viaMenor },
  highway_major_casing: { 'line-color': C.borde },
  highway_major_inner: { 'line-color': C.viaMayor },
  highway_major_subtle: { 'line-color': C.viaMayor },
  highway_motorway_casing: { 'line-color': C.borde },
  highway_motorway_inner: { 'line-color': C.autovia },
  highway_motorway_subtle: { 'line-color': C.autovia },
  highway_motorway_bridge_casing: { 'line-color': C.borde },
  highway_motorway_bridge_inner: { 'line-color': C.autovia },
  railway_transit: { 'line-color': C.tren },
  railway_transit_dashline: { 'line-color': C.tierra },
  railway_service: { 'line-color': C.tren },
  railway_service_dashline: { 'line-color': C.tierra },
  railway: { 'line-color': C.tren },
  railway_dashline: { 'line-color': C.tierra },
  boundary_3: { 'line-color': '#2a3550' },
  boundary_2: { 'line-color': '#2a3550' },
};

// Descarga el estilo base de OpenFreeMap y lo re-colorea a tema oscuro.
export async function crearEstilo() {
  const respuesta = await fetch(ESTILO_BASE);
  if (!respuesta.ok) throw new Error('No se pudo cargar el estilo del mapa');
  const estilo = await respuesta.json();

  estilo.layers = estilo.layers.filter(
    (l) => !/shield|ice_shelf|glacier|label_country|label_state|boundary_disputed|^building$/.test(l.id)
  );

  for (const capa of estilo.layers) {
    // Nombres de agua: solo mar y bahías (fuera fuentes y estanques, que ensucian el centro).
    if (/^water_name/.test(capa.id)) {
      capa.filter = ['all', capa.filter, ['match', ['get', 'class'], ['ocean', 'sea', 'bay', 'strait'], true, false]];
    }
    const cambios = COLORES_CAPA[capa.id];
    if (cambios) capa.paint = { ...(capa.paint || {}), ...cambios };
    if (capa.type === 'symbol') {
      const claro = /^label_(city|town|village)/.test(capa.id);
      const agua = /^water/.test(capa.id);
      // Calles y barrios más apagados: el protagonista es el dato.
      const tenue = /^highway-name|^label_other|^airport/.test(capa.id);
      capa.paint = {
        ...(capa.paint || {}),
        'text-color': agua ? '#3f86c4' : claro ? C.textoClaro : tenue ? '#4f5c78' : C.texto,
        'text-halo-color': C.halo,
        'text-halo-width': 1.2,
        'text-halo-blur': 0.5,
      };
    }
  }
  return estilo;
}

// Las columnas nacen en el tejado del edificio (propiedad "hb", que rellena crearPintorEdificios)
// y suben 10 m + 0,1 m por cada euro de precio: así siempre sobresalen y los caros destacan más.
// Si un anuncio no cae en ningún edificio conocido, la columna sale del suelo y mide 30 m más.
const BASE_COLUMNA = ['coalesce', ['get', 'hb'], 0];
const ALTURA_PLENA = ['+', ['coalesce', ['get', 'hb'], 30], 10, ['*', ['min', ['get', 'p'], 600], 0.1]];
// Ola de entrada: el estado global "ola" (0 → 1,6) hace crecer cada columna desde su base según su
// distancia "r" al centro (0 centro, 1 lejos). Con ola = 2 todas están a su altura completa.
// insignias.js calcula el mismo factor para que logos y efectos sigan a la punta mientras crece.
const FACTOR_OLA = ['max', 0, ['min', 1, ['/', ['-', ['global-state', 'ola'], ['*', ['coalesce', ['get', 'r'], 0], 0.6]], 0.4]]];
const ALTURA_COLUMNA = ['+', BASE_COLUMNA, ['*', FACTOR_OLA, ['-', ALTURA_PLENA, BASE_COLUMNA]]];

// Condición "el precio cae en el tramo [lo, hi)" (para resaltar un tramo de la leyenda).
const enTramo = (rango) => ['all', ['>=', ['get', 'p'], rango[0]], ['<', ['get', 'p'], rango[1]]];

// Color de un alojamiento: rampa por precio, con estados de hover/selección, modo comparables
// y, opcionalmente, un tramo de precio resaltado (el resto se apaga).
export function expresionColorAloj(modoComparables, rango = null) {
  const rampa = expresionRampa(['get', 'p']);
  return [
    'case',
    ['boolean', ['feature-state', 'sel'], false], '#ff5a5f',
    ['boolean', ['feature-state', 'hover'], false], '#ffffff',
    ...(modoComparables
      ? [['boolean', ['feature-state', 'comp'], false], rampa, '#2e3a58']
      : rango ? [enTramo(rango), rampa, '#2e3a58'] : [rampa]),
  ];
}

// Color de la punta de cada columna: el rojo de Airbnb, para que se entienda de qué es cada columna.
// En modo comparables las que no lo son se apagan con el mismo gris de su columna.
const ROJO_AIRBNB = '#ff5a5f';
export function expresionColorPunta(modoComparables, rango = null) {
  return [
    'case',
    ['boolean', ['feature-state', 'sel'], false], '#ffd9da',
    ['boolean', ['feature-state', 'hover'], false], '#ffffff',
    ...(modoComparables
      ? [['boolean', ['feature-state', 'comp'], false], ROJO_AIRBNB, '#2e3a58']
      : rango ? [enTramo(rango), ROJO_AIRBNB, '#2e3a58'] : [ROJO_AIRBNB]),
  ];
}

// Añade edificios 3D y las capas de alojamientos.
export function anadirCapas(map, puntos, hexagonos) {
  const primeraEtiqueta = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;

  // Brillo de la línea de costa (como el borde luminoso de la portada).
  const mar = ['match', ['get', 'class'], ['ocean', 'sea', 'bay'], true, false];
  map.addLayer(
    {
      id: 'costa-halo',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'water',
      filter: mar,
      paint: {
        'line-color': '#38bdf8',
        'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 10, 4, 14, 14, 17, 40],
        'line-blur': ['interpolate', ['exponential', 1.6], ['zoom'], 10, 4, 14, 14, 17, 40],
        'line-opacity': 0.22,
      },
    },
    primeraEtiqueta
  );
  map.addLayer(
    {
      id: 'costa-linea',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'water',
      filter: mar,
      paint: {
        'line-color': '#6fd3ff',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 15, 1.6, 18, 3],
        'line-opacity': 0.75,
      },
    },
    primeraEtiqueta
  );

  // Edificios reales en 3D, siempre en gris oscuro.
  const altura = ['coalesce', ['get', 'render_height'], 6];
  const base = ['coalesce', ['get', 'render_min_height'], 0];
  map.addLayer(
    {
      id: 'edificios',
      type: 'fill-extrusion',
      source: 'openmaptiles',
      'source-layer': 'building',
      minzoom: 12.5,
      filter: ['!=', ['get', 'hide_3d'], true],
      paint: {
        'fill-extrusion-color': ['interpolate', ['linear'], altura, 0, '#121a2b', 30, '#1a2438', 80, '#232f4a'],
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 12.5, 0, 13.4, altura],
        'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 12.5, 0, 13.4, base],
        'fill-extrusion-opacity': 0.94,
        'fill-extrusion-vertical-gradient': true,
      },
    },
    primeraEtiqueta
  );

  // Edificios con anuncio: solo la planta individual que contiene cada anuncio,
  // coloreada por la mediana de sus precios (la rellena crearPintorEdificios).
  map.addSource('edificios-airbnb', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer(
    {
      id: 'edificios-airbnb',
      type: 'fill-extrusion',
      source: 'edificios-airbnb',
      minzoom: 14,
      paint: {
        'fill-extrusion-color': [
          'case',
          ['<', ['coalesce', ['feature-state', 'p'], -1], 0],
          ['interpolate', ['linear'], ['get', 'h'], 0, '#121a2b', 30, '#1a2438', 80, '#232f4a'],
          expresionRampa(['coalesce', ['feature-state', 'p'], 0]),
        ],
        'fill-extrusion-height': ['get', 'h'],
        'fill-extrusion-base': ['get', 'b'],
        'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.6, 0.96],
        'fill-extrusion-vertical-gradient': true,
      },
    },
    primeraEtiqueta
  );

  map.addSource('rotulo-mar', {
    type: 'geojson',
    data: { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [-4.4105, 36.7005] } },
  });
  map.addLayer({
    id: 'rotulo-mar',
    type: 'symbol',
    source: 'rotulo-mar',
    minzoom: 11.5,
    layout: {
      'text-field': 'MÁLAGA',
      'text-font': ['Noto Sans Bold'],
      'text-size': ['interpolate', ['exponential', 2], ['zoom'], 11.5, 18, 13.5, 72, 15.5, 288],
      'text-letter-spacing': 0.35,
      'text-pitch-alignment': 'map',
      'text-rotation-alignment': 'map',
      'text-rotate': -12,
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: {
      'text-color': '#ffffff',
      'text-opacity': ['interpolate', ['linear'], ['zoom'], 11.5, 0, 12.5, 0.16, 15.5, 0.16, 16.5, 0],
    },
  });

  map.addSource('aloj', { type: 'geojson', data: puntos });
  map.addSource('aloj-hex', { type: 'geojson', data: hexagonos });

  // Halo suave a vista de ciudad.
  map.addLayer(
    {
      id: 'aloj-halo',
      type: 'circle',
      source: 'aloj',
      maxzoom: 15.5,
      paint: {
        'circle-color': expresionRampa(['get', 'p']),
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 3, 13, 7, 15, 12],
        'circle-blur': 1,
        'circle-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.35, 14, 0.22, 15.4, 0],
      },
    },
    primeraEtiqueta
  );

  // Puntos (vista lejana). Se desvanecen cuando aparecen las columnas.
  map.addLayer(
    {
      id: 'aloj-puntos',
      type: 'circle',
      source: 'aloj',
      paint: {
        'circle-color': expresionColorAloj(false),
        'circle-radius': [
          'interpolate', ['linear'], ['zoom'],
          10, ['case', ['boolean', ['feature-state', 'sel'], false], 6, 1.6],
          13, ['case', ['boolean', ['feature-state', 'sel'], false], 8, 2.6],
          15, ['case', ['boolean', ['feature-state', 'sel'], false], 9, 4],
        ],
        'circle-opacity': ['interpolate', ['linear'], ['zoom'], 14.6, 1, 15.4, 0],
        'circle-stroke-width': ['case', ['boolean', ['feature-state', 'hover'], false], 2, ['boolean', ['feature-state', 'sel'], false], 2, 0],
        'circle-stroke-color': '#ff5a5f',
        'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], 14.6, 1, 15.4, 0],
        'circle-pitch-alignment': 'map',
      },
    },
    primeraEtiqueta
  );

  // Brillo suave en el suelo, al pie de cada columna, del color de su precio.
  map.addLayer(
    {
      id: 'aloj-brillo',
      type: 'circle',
      source: 'aloj',
      minzoom: 14.6,
      paint: {
        'circle-color': expresionRampa(['get', 'p']),
        'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 15, 5, 17, 20, 19, 70],
        'circle-blur': 1,
        'circle-opacity': ['interpolate', ['linear'], ['zoom'], 14.6, 0, 15.4, 0.5],
        'circle-pitch-alignment': 'map',
      },
    },
    primeraEtiqueta
  );

  // Columnas 3D (vista cercana): una por anuncio, altura y color según el precio.
  map.addLayer(
    {
      id: 'aloj-columnas',
      type: 'fill-extrusion',
      source: 'aloj-hex',
      minzoom: 14.4,
      paint: {
        'fill-extrusion-color': expresionColorAloj(false),
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14.4, 0, 15.2, ALTURA_COLUMNA],
        'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 14.4, 0, 15.2, BASE_COLUMNA],
        // De cerca se afinan un poco, pero siguen bien visibles sobre el tejado.
        'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 15.2, 0.96, 16.5, 0.9, 18, 0.8],
        'fill-extrusion-vertical-gradient': true,
      },
    },
    primeraEtiqueta
  );

  // Punta luminosa: los últimos 2,5 m de cada columna, en blanco, como una baliza.
  map.addLayer(
    {
      id: 'aloj-puntas',
      type: 'fill-extrusion',
      source: 'aloj-hex',
      minzoom: 14.4,
      paint: {
        'fill-extrusion-color': expresionColorPunta(false),
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14.4, 0, 15.2, ALTURA_COLUMNA],
        'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 14.4, 0, 15.2, ['max', 0, ['-', ALTURA_COLUMNA, 2.5]]],
        'fill-extrusion-opacity': 1,
        'fill-extrusion-vertical-gradient': false,
      },
    },
    primeraEtiqueta
  );
}

// ---------------------------------------------------------------
// Edificios coloreados por precio
// Solo se pinta la planta de un edificio si un anuncio cae DENTRO de ella.
// Las teselas agrupan a veces muchos edificios en un multipolígono, así que
// cada planta se copia a una capa propia (edificios-airbnb) y se colorea sola.
// Los edificios sin anuncios se quedan en el gris oscuro de base.
// ---------------------------------------------------------------
const CELDA = 0.0006; // ~65 m, rejilla para buscar anuncios candidatos rápido
const PRESUPUESTO_MS = 8; // trabajo máximo por tramo, para no bloquear la animación

// ¿Está el punto (x, y) dentro del polígono? (regla par-impar, respeta patios/huecos)
function puntoEnPoligono(x, y, anillos) {
  let dentro = false;
  for (const anillo of anillos) {
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
      const [xi, yi] = anillo[i];
      const [xj, yj] = anillo[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
    }
  }
  return dentro;
}

// Límites (lon/lat) de una tesela z/x/y.
function limitesTesela(z, x, y) {
  const n = 2 ** z;
  const lat = (t) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * t) / n))) * 180) / Math.PI;
  return { oeste: (x / n) * 360 - 180, este: ((x + 1) / n) * 360 - 180, norte: lat(y), sur: lat(y + 1) };
}

// Pide trabajo en los huecos libres del navegador (o en el siguiente turno si no hay soporte).
const enHueco = window.requestIdleCallback
  ? (fn) => requestIdleCallback(fn, { timeout: 300 })
  : (fn) => setTimeout(fn, 16);

/*
 * Rendimiento:
 *  - La geometría se calcula UNA vez por tesela (z14) y edificio, nunca al filtrar.
 *  - El trabajo se reparte en tramos de pocos milisegundos (no hay tirones).
 *  - Solo se envían al mapa los edificios nuevos (updateData).
 *  - Al filtrar solo cambia el color de cada planta vía feature-state:
 *    sin anuncios visibles, la planta toma el gris del edificio base.
 */
export function crearPintorEdificios(map, todos) {
  const fuente = map.getSource('edificios-airbnb');
  const rejilla = new Map();
  const clave = (x, y) => x * 100000 + y;
  for (const a of todos) {
    const x = a.mlon ?? a.lon; // misma posición que la columna del anuncio
    const y = a.mlat ?? a.lat;
    const k = clave(Math.floor(x / CELDA), Math.floor(y / CELDA));
    let celda = rejilla.get(k);
    if (!celda) rejilla.set(k, (celda = []));
    celda.push({ x, y, i: a.i });
  }
  const precio = new Float64Array(Math.max(...todos.map((a) => a.i)) + 1);
  for (const a of todos) precio[a.i] = a.p;

  const teselasVistas = new Set();
  const plantas = []; // { id, ids: [índices de anuncios] }
  const geojson = []; // features ya enviadas al mapa
  let nuevas = [];
  const tejados = new Map(); // anuncio -> altura del tejado de su edificio (m), pendiente de enviar a las columnas
  const tejadosTodos = new Map(); // lo mismo, pero permanente: lo usan los logos para saber dónde está la punta
  let cola = [];
  let trabajando = false;
  let visibles = null; // Uint8Array con los anuncios visibles (null = todos)

  function idsDentro(anillos, lim) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of anillos[0]) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    // Solo cuentan anuncios dentro de la propia tesela (no de su margen), para no duplicar plantas.
    minX = Math.max(minX, lim.oeste); maxX = Math.min(maxX, lim.este);
    minY = Math.max(minY, lim.sur); maxY = Math.min(maxY, lim.norte);
    if (minX > maxX || minY > maxY) return null;
    let ids = null;
    for (let cx = Math.floor(minX / CELDA); cx <= Math.floor(maxX / CELDA); cx++) {
      for (let cy = Math.floor(minY / CELDA); cy <= Math.floor(maxY / CELDA); cy++) {
        const celda = rejilla.get(clave(cx, cy));
        if (!celda) continue;
        for (const a of celda) {
          if (a.x < minX || a.x > maxX || a.y < minY || a.y > maxY) continue;
          if (puntoEnPoligono(a.x, a.y, anillos)) (ids ||= []).push(a.i);
        }
      }
    }
    return ids;
  }

  // Agranda la planta unos centímetros para que tape las paredes del edificio gris de debajo.
  function agrandar(anillos) {
    const ext = anillos[0];
    let cx = 0, cy = 0;
    for (const [x, y] of ext) { cx += x; cy += y; }
    cx /= ext.length; cy /= ext.length;
    const k = 1.004;
    return anillos.map((r) => r.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]));
  }

  // Mediana de los anuncios visibles de la planta (-1 si no queda ninguno).
  function precioPlanta(pl) {
    const v = [];
    for (const i of pl.ids) if (!visibles || visibles[i]) v.push(precio[i]);
    if (!v.length) return -1;
    if (v.length > 1) v.sort((x, y) => x - y);
    return v[v.length >> 1];
  }
  const colorear = (pl) => map.setFeatureState({ source: 'edificios-airbnb', id: pl.id }, { p: precioPlanta(pl) });

  // Recoge las teselas z14 nuevas (las de zoom menor fusionan manzanas enteras: se ignoran).
  function recoger() {
    if (map.getZoom() < 13.5) return;
    let hay = false;
    const origen = new Map(); // la misma tesela puede venir repetida (sobreescalada): vale la primera
    for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'building' })) {
      if (f._z < 14) continue;
      const k = `${f._z}/${f._x}/${f._y}`;
      if (teselasVistas.has(k)) continue;
      const buffer = f._vectorTileFeature?._pbf ?? k;
      if (!origen.has(k)) origen.set(k, buffer);
      else if (origen.get(k) !== buffer) continue;
      cola.push(f);
      hay = true;
    }
    for (const k of origen.keys()) teselasVistas.add(k);
    if (hay && !trabajando) { trabajando = true; enHueco(trabajar); }
  }

  function trabajar() {
    const t0 = performance.now();
    while (cola.length && performance.now() - t0 < PRESUPUESTO_MS) {
      const f = cola.pop();
      if (f.properties.hide_3d) continue;
      const lim = limitesTesela(f._z, f._x, f._y);
      const g = f.geometry; // la decodificación ocurre aquí, de una en una
      const partes = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      for (const anillos of partes) {
        const ids = idsDentro(anillos, lim);
        if (!ids) continue;
        const pl = { id: plantas.length, ids };
        plantas.push(pl);
        const h = (f.properties.render_height ?? 6) + 0.4;
        for (const i of ids) { tejados.set(i, h); tejadosTodos.set(i, h); }
        const feat = {
          type: 'Feature',
          id: pl.id,
          properties: { h, b: f.properties.render_min_height ?? 0 },
          geometry: { type: 'Polygon', coordinates: agrandar(anillos) },
        };
        nuevas.push(feat);
        colorear(pl);
      }
    }
    if (cola.length) return enHueco(trabajar);
    trabajando = false;
    volcar();
  }

  function volcar() {
    // Las columnas de los anuncios de estos edificios pasan a nacer en su tejado.
    const hex = map.getSource('aloj-hex');
    if (tejados.size && typeof hex?.updateData === 'function') {
      hex.updateData({
        update: [...tejados].map(([id, valor]) => ({ id, addOrUpdateProperties: [{ key: 'hb', value: valor }] })),
      });
      tejados.clear();
    }
    if (!nuevas.length) return;
    geojson.push(...nuevas);
    if (typeof fuente.updateData === 'function') fuente.updateData({ add: nuevas });
    else fuente.setData({ type: 'FeatureCollection', features: geojson });
    nuevas = [];
  }

  let pendiente = null;
  const programar = (ms) => {
    if (pendiente) return;
    pendiente = setTimeout(() => { pendiente = null; recoger(); }, ms);
  };
  map.on('sourcedata', (e) => { if (e.sourceId === 'openmaptiles' && e.tile) programar(250); });
  map.on('idle', () => programar(0));

  return {
    /** Cambia qué anuncios cuentan para el color (filtros o comparables). Es barato. */
    actualizar(lista) {
      if (lista === todos || lista.length === todos.length) visibles = null;
      else {
        visibles = new Uint8Array(precio.length);
        for (const a of lista) visibles[a.i] = 1;
      }
      for (const pl of plantas) colorear(pl);
    },
    get total() { return plantas.length; },
    /** Altura (m) del tejado del edificio donde cae el anuncio i, o undefined si no se conoce. */
    tejado: (i) => tejadosTodos.get(i),
  };
}
