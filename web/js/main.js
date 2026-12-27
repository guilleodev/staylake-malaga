// StayLake Málaga · aplicación principal
import {
  colorPrecio, nombreDistrito, nombreTipo, TIPOS, num, eur, decimal1, mediana,
  reducirMovimiento, esMovil, escapar, ICONO_AIRBNB,
} from './util.js';
import { crearEstilo, anadirCapas, crearPintorEdificios, expresionColorAloj, expresionColorPunta } from './mapa.js';
import { crearInsignias } from './insignias.js';
import { crearModelo, iniciarCalculadora } from './calculadora.js';

const PRECIO_MAX = 1000;
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------
// Bienvenida
// ---------------------------------------------------------------
const bienvenida = {
  progreso(pct, texto) {
    $('progreso-barra').style.width = `${pct}%`;
    if (texto) $('bienvenida-estado').textContent = texto;
  },
  ocultar() {
    $('bienvenida').classList.add('fuera');
    setTimeout(() => $('bienvenida').remove(), 1000);
  },
};

function hayWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------
// Datos
// ---------------------------------------------------------------
async function cargarDatos() {
  const [ra, rp] = await Promise.all([fetch('data/alojamientos.json'), fetch('data/predicciones.json')]);
  if (!ra.ok || !rp.ok) throw new Error('No se pudieron cargar los datos');
  const [col, pred] = await Promise.all([ra.json(), rp.json()]);

  const total = col.latitud.length;
  const alojs = [];
  for (let i = 0; i < total; i++) {
    const p = col.precio_valido[i];
    if (p == null || p > PRECIO_MAX) continue; // como en el modelo
    alojs.push({
      i,
      lat: col.latitud[i],
      lon: col.longitud[i],
      p,
      d: col.distrito[i],
      t: col.tipo_alojamiento[i],
      cap: col.capacidad[i],
      dorm: col.dormitorios[i],
      ban: col.banos[i],
      rat: col.puntuacion[i],
      sh: col.es_superhost[i],
    });
  }
  return { alojs, totalConPrecio: total, pred };
}

// Separa ligeramente los anuncios con coordenadas idénticas (espiral de pocos metros)
// para que no se solapen las columnas. La ubicación ya es aproximada.
function separarDuplicados(alojs) {
  const vistos = new Map();
  for (const a of alojs) {
    const k = `${a.lat},${a.lon}`;
    const n = vistos.get(k) || 0;
    vistos.set(k, n + 1);
    a.mlat = a.lat;
    a.mlon = a.lon;
    if (n > 0) {
      const ang = n * 2.399963;
      const r = 9 * Math.sqrt(n);
      a.mlat += (r * Math.sin(ang)) / 111320;
      a.mlon += (r * Math.cos(ang)) / (111320 * Math.cos((a.lat * Math.PI) / 180));
    }
  }
}

const CENTRO_OLA = [-4.4215, 36.7215];

function geojson(alojs) {
  const puntos = { type: 'FeatureCollection', features: [] };
  const hex = { type: 'FeatureCollection', features: [] };
  const R = 3.2; // radio de la columna (m): algo más gruesa para que se vea sobre los edificios
  for (const a of alojs) {
    // r: distancia al centro de Málaga (0 en el centro, 1 a 1,5 km o más). La usa la ola de entrada de las columnas.
    const dx = (a.mlon - CENTRO_OLA[0]) * 111320 * Math.cos((a.mlat * Math.PI) / 180);
    const dy = (a.mlat - CENTRO_OLA[1]) * 111320;
    a.r = Math.min(1, Math.hypot(dx, dy) / 1500);
    const props = { p: a.p, d: a.d, t: a.t, r: a.r };
    puntos.features.push({ type: 'Feature', id: a.i, properties: props, geometry: { type: 'Point', coordinates: [a.mlon, a.mlat] } });
    const kx = 111320 * Math.cos((a.mlat * Math.PI) / 180);
    const anillo = [];
    for (let k = 0; k <= 6; k++) {
      const ang = (Math.PI / 3) * (k % 6) + Math.PI / 6;
      anillo.push([a.mlon + (R * Math.cos(ang)) / kx, a.mlat + (R * Math.sin(ang)) / 111320]);
    }
    hex.features.push({ type: 'Feature', id: a.i, properties: props, geometry: { type: 'Polygon', coordinates: [anillo] } });
  }
  return { puntos, hex };
}

// Centro de cada distrito (mediana de coordenadas de sus anuncios).
function centrosDistrito(alojs) {
  const grupos = {};
  for (const a of alojs) (grupos[a.d] ||= []).push(a);
  const res = {};
  for (const [d, lista] of Object.entries(grupos)) {
    res[d] = {
      lon: mediana(lista.map((a) => a.lon)),
      lat: mediana(lista.map((a) => a.lat)),
      n: lista.length,
      med: mediana(lista.map((a) => a.p)),
    };
  }
  return res;
}

// ---------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------
async function iniciar() {
  if (!hayWebGL()) {
    $('bienvenida').remove();
    $('sin-webgl').hidden = false;
    return;
  }

  bienvenida.progreso(15, 'Cargando 8.395 alojamientos…');
  let datos, estilo;
  try {
    [datos, estilo] = await Promise.all([cargarDatos(), crearEstilo()]);
  } catch (err) {
    console.error(err);
    bienvenida.progreso(100, 'No se pudieron cargar los datos o el mapa. Revisa tu conexión y recarga la página.');
    return;
  }
  const { alojs, pred } = datos;
  separarDuplicados(alojs);
  const porId = new Map(alojs.map((a) => [a.i, a]));
  const centros = centrosDistrito(alojs);
  const modelo = crearModelo(pred);
  bienvenida.progreso(45, 'Levantando la ciudad en 3D…');

  const VISTA_INTRO = { center: [-4.4205, 36.7195], zoom: 15.25, pitch: 62, bearing: -28 };
  const VISTA_GENERAL = { center: [-4.4275, 36.7135], zoom: 13.35, pitch: 56, bearing: -18 };

  const map = new maplibregl.Map({
    container: 'mapa',
    style: estilo,
    state: { ola: 2 }, // ola de entrada de las columnas: 2 = todas a su altura completa (ver mapa.js)
    center: [-4.44, 36.705],
    zoom: 11.3,
    pitch: 20,
    bearing: 0,
    maxPitch: 78,
    minZoom: 9.5,
    maxZoom: 19,
    maxBounds: [[-4.85, 36.5], [-4.0, 37.0]],
    attributionControl: false,
    // En pantallas muy densas el antialias apenas se nota y cuesta mucho: se limita la resolución.
    pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
    canvasContextAttributes: { antialias: (window.devicePixelRatio || 1) < 2, powerPreference: 'high-performance' },
    fadeDuration: 200,
    locale: {
      'Map.Title': 'Mapa',
      'NavigationControl.ZoomIn': 'Acercar',
      'NavigationControl.ZoomOut': 'Alejar',
      'NavigationControl.ResetBearing': 'Arrastra para girar; clic para orientar al norte',
      'AttributionControl.ToggleAttribution': 'Mostrar u ocultar atribución',
    },
  });
  window.__mapa = map; // útil para depurar desde la consola

  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
  map.addControl(
    new maplibregl.AttributionControl({
      compact: false,
      customAttribution: 'Datos: <a href="https://insideairbnb.com/get-the-data/" target="_blank" rel="noopener">Inside Airbnb</a> (CC BY 4.0)',
    }),
    'bottom-right'
  );

  map.on('error', (e) => console.warn('MapLibre:', e?.error?.message || e));

  await new Promise((res) => map.on('load', res));
  bienvenida.progreso(75, 'Pintando los alojamientos…');

  try {
    map.setSky({
      'sky-color': '#070b14',
      'horizon-color': '#0f1d38',
      'fog-color': '#0a1426',
      'sky-horizon-blend': 0.6,
      'horizon-fog-blend': 0.8,
      'fog-ground-blend': 0.7,
    });
  } catch { /* opcional */ }
  map.setLight({ anchor: 'viewport', color: '#ffffff', intensity: 0.42, position: [1.4, 200, 35] });

  const { puntos, hex } = geojson(alojs);
  anadirCapas(map, puntos, hex);
  map.setGlobalStateProperty('ola', 2); // las capas recién creadas solo leen el estado global tras fijarlo
  const pintor = crearPintorEdificios(map, alojs);
  // Logo de Airbnb sobre la punta de cada columna (canvas encima del mapa, proyección exacta).
  // El canvas va dentro del contenedor del mapa, antes de los marcadores: así las etiquetas de precio
  // (pines HTML) quedan por encima de la funda y los logos, y no por detrás.
  map.getCanvasContainer().appendChild($('insignias'));
  // Anuncios que se están enseñando: filtrados, o los comparables, y si hay un tramo de la leyenda resaltado, solo ese tramo.
  let rangoLey = null; // [desde, hasta) en euros
  const listaActual = () => {
    const base = modoComparables ? comparablesActuales : filtrados;
    return rangoLey && !modoComparables ? base.filter((a) => a.p >= rangoLey[0] && a.p < rangoLey[1]) : base;
  };
  const efectos = crearInsignias(map, $('insignias'), listaActual, pintor.tejado);

  // -------------------------------------------------------------
  // Estado de filtros
  // -------------------------------------------------------------
  const tiposPresentes = Object.keys(TIPOS).filter((t) => alojs.some((a) => a.t === t));
  const filtro = { distrito: '', tipos: new Set(tiposPresentes), min: 0, max: PRECIO_MAX };
  let filtrados = alojs;

  const sliderAPrecio = (v) => Math.round((PRECIO_MAX * (v / 100) ** 2) / 5) * 5;
  const precioASlider = (p) => 100 * Math.sqrt(p / PRECIO_MAX);

  function expresionFiltro() {
    const cond = ['all', ['in', ['get', 't'], ['literal', [...filtro.tipos]]], ['>=', ['get', 'p'], filtro.min], ['<=', ['get', 'p'], filtro.max]];
    if (filtro.distrito) cond.push(['==', ['get', 'd'], filtro.distrito]);
    return cond;
  }

  function aplicarFiltros() {
    filtrados = alojs.filter(
      (a) => filtro.tipos.has(a.t) && a.p >= filtro.min && a.p <= filtro.max && (!filtro.distrito || a.d === filtro.distrito)
    );
    const expr = expresionFiltro();
    for (const id of ['aloj-halo', 'aloj-puntos', 'aloj-brillo', 'aloj-columnas', 'aloj-puntas']) map.setFilter(id, expr);
    $('kpi-total').textContent = num(filtrados.length);
    const med = mediana(filtrados.map((a) => a.p));
    $('kpi-mediana').textContent = med == null ? '—' : eur(med);
    $('kpi-mediana').style.color = med == null ? '' : colorPrecio(med);
    contarEnPantalla();
    dibujarHistograma();
    // Marca en cian cada filtro que no está en su valor por defecto; el botón Restablecer sale si hay alguno.
    const activos = {
      distrito: !!filtro.distrito,
      tipos: filtro.tipos.size !== tiposPresentes.length,
      precio: filtro.min !== 0 || filtro.max !== PRECIO_MAX,
    };
    selD.closest('.campo').classList.toggle('activo', activos.distrito);
    $('f-tipos').closest('.campo').classList.toggle('activo', activos.tipos);
    fMin.closest('.campo').classList.toggle('activo', activos.precio);
    $('f-reset').hidden = !Object.values(activos).some(Boolean);
    marcarTramoActivo();
    // Los edificios se repintan cuando el usuario deja de mover el control (no en cada paso).
    repintarEdificios();
    if (seleccion != null && !filtrados.some((a) => a.i === seleccion)) deseleccionar();
  }

  // Recolorear edificios es barato (solo feature-state), pero se agrupa a ~10 veces por segundo
  // mientras se arrastra un control, para dejar los fotogramas al mapa.
  let temporizadorEdificios = null;
  let ultimoRepintado = 0;
  function repintarEdificios(inmediato = false) {
    clearTimeout(temporizadorEdificios);
    const hacer = () => {
      ultimoRepintado = performance.now();
      pintor.actualizar(listaActual());
      map.triggerRepaint(); // asegura que el mapa se redibuja aunque no haya movimiento
    };
    const espera = inmediato ? 0 : Math.max(0, 100 - (performance.now() - ultimoRepintado));
    temporizadorEdificios = setTimeout(hacer, espera);
  }

  function contarEnPantalla() {
    const b = map.getBounds();
    const o = b.getWest(), e = b.getEast(), su = b.getSouth(), no = b.getNorth();
    let n = 0;
    for (const a of filtrados) if (a.mlon >= o && a.mlon <= e && a.mlat >= su && a.mlat <= no) n++;
    $('kpi-pantalla').textContent = num(n);
  }
  map.on('moveend', contarEnPantalla);

  // ---- Controles de filtro
  const selD = $('f-distrito');
  const conteoD = {};
  for (const a of alojs) conteoD[a.d] = (conteoD[a.d] || 0) + 1;
  Object.keys(conteoD)
    .sort((x, y) => nombreDistrito(x).localeCompare(nombreDistrito(y), 'es'))
    .forEach((d) => selD.add(new Option(`${nombreDistrito(d)} (${num(conteoD[d])})`, d)));
  // Si hay un cálculo resaltado en el mapa y el usuario toca un filtro, el resaltado se quita:
  // si no, el mapa mezclaría los comparables atenuados con el filtro nuevo y se vería roto.
  function salirDeComparables() {
    if (modoComparables) calculadora.limpiar();
  }

  selD.addEventListener('change', () => {
    salirDeComparables();
    filtro.distrito = selD.value;
    aplicarFiltros();
    lanzarOla();
    if (filtro.distrito) volarADistrito(filtro.distrito);
  });

  const conteoT = {};
  for (const a of alojs) conteoT[a.t] = (conteoT[a.t] || 0) + 1;
  $('f-tipos').innerHTML = tiposPresentes
    .map(
      (t, k) => `<span class="conmutador"><input type="checkbox" id="f-tipo-${k}" value="${escapar(t)}" checked>
      <label for="f-tipo-${k}">${escapar(nombreTipo(t))} <small>${num(conteoT[t])}</small></label></span>`
    )
    .join('');
  $('f-tipos').addEventListener('change', (e) => {
    salirDeComparables();
    const t = e.target.value;
    if (e.target.checked) filtro.tipos.add(t);
    else filtro.tipos.delete(t);
    aplicarFiltros();
    lanzarOla();
  });

  const fMin = $('f-min');
  const fMax = $('f-max');
  function leerRango(origen) {
    let a = Number(fMin.value);
    let b = Number(fMax.value);
    if (a > b - 4) {
      if (origen === fMin) { a = b - 4; fMin.value = a; } else { b = a + 4; fMax.value = b; }
    }
    filtro.min = sliderAPrecio(a);
    filtro.max = sliderAPrecio(b);
    fMin.setAttribute('aria-valuetext', eur(filtro.min));
    fMax.setAttribute('aria-valuetext', filtro.max >= PRECIO_MAX ? `${eur(PRECIO_MAX)} o más` : eur(filtro.max));
    $('rango-relleno').style.left = `${a}%`;
    $('rango-relleno').style.right = `${100 - b}%`;
    $('f-precio-texto').textContent = `${eur(filtro.min)} – ${eur(filtro.max)}`;
  }
  let rangoPendiente = null;
  for (const inp of [fMin, fMax]) {
    inp.addEventListener('input', () => {
      salirDeComparables();
      leerRango(inp);
      cancelAnimationFrame(rangoPendiente);
      rangoPendiente = requestAnimationFrame(aplicarFiltros);
    });
  }
  leerRango();

  $('f-reset').addEventListener('click', () => {
    salirDeComparables();
    selD.value = '';
    filtro.distrito = '';
    filtro.tipos = new Set(tiposPresentes);
    $('f-tipos').querySelectorAll('input').forEach((i) => (i.checked = true));
    fMin.value = 0;
    fMax.value = 100;
    leerRango();
    aplicarFiltros();
    lanzarOla();
  });

  // ---- Ola de entrada: las columnas crecen desde su base, del centro hacia fuera.
  let animOla = null;
  function lanzarOla() {
    if (reducirMovimiento()) return;
    cancelAnimationFrame(animOla);
    const t0 = performance.now();
    const DURACION = 1700;
    const poner = (g) => {
      map.setGlobalStateProperty('ola', g);
      efectos.ola(g);
    };
    poner(0);
    const paso = (ahora) => {
      const t = Math.min(1, (ahora - t0) / DURACION);
      if (t >= 1) return poner(2); // 2 = todo a su altura completa
      poner(1.6 * (1 - (1 - t) ** 1.5));
      animOla = requestAnimationFrame(paso);
    };
    animOla = requestAnimationFrame(paso);
  }

  // ---- Leyenda interactiva: al pasar por un tramo de precio se resaltan esos anuncios; un clic lo deja como filtro.
  const TRAMOS = [[0, 60], [60, 100], [100, 140], [140, 190], [190, 280], [280, 1e9]];
  const textoTramo = ([d, h]) => (d === 0 ? `Hasta ${eur(h)}` : h >= 1e9 ? `${eur(d)} o más` : `${eur(d)} – ${eur(h)}`);
  const zonasLey = $('leyenda-zonas');
  zonasLey.innerHTML = TRAMOS.map((t, k) => `<button type="button" data-tramo="${k}" aria-label="Resaltar anuncios de ${textoTramo(t)}"></button>`).join('');
  const etiquetaLey = $('leyenda-tramo');

  function resaltarTramo(rango) {
    rangoLey = rango;
    if (!modoComparables) {
      map.setPaintProperty('aloj-puntos', 'circle-color', expresionColorAloj(false, rango));
      map.setPaintProperty('aloj-columnas', 'fill-extrusion-color', expresionColorAloj(false, rango));
      map.setPaintProperty('aloj-puntas', 'fill-extrusion-color', expresionColorPunta(false, rango));
      repintarEdificios(true);
    }
    if (rango && !modoComparables) {
      const n = filtrados.filter((a) => a.p >= rango[0] && a.p < rango[1]).length;
      etiquetaLey.textContent = `${textoTramo(rango)} · ${num(n)} anuncios`;
      etiquetaLey.hidden = false;
    } else etiquetaLey.hidden = true;
    map.triggerRepaint();
  }
  zonasLey.addEventListener('pointerover', (e) => {
    const b = e.target.closest('[data-tramo]');
    if (b) resaltarTramo(TRAMOS[b.dataset.tramo]);
  });
  zonasLey.addEventListener('pointerleave', () => resaltarTramo(null));
  zonasLey.addEventListener('focusin', (e) => resaltarTramo(TRAMOS[e.target.dataset.tramo]));
  zonasLey.addEventListener('focusout', () => resaltarTramo(null));
  zonasLey.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tramo]');
    if (!b) return;
    salirDeComparables();
    const [d, h] = TRAMOS[b.dataset.tramo];
    const yaFijo = b.classList.contains('activa');
    fMin.value = yaFijo ? 0 : precioASlider(d);
    fMax.value = yaFijo ? 100 : h >= 1e9 ? 100 : precioASlider(h);
    leerRango();
    if (!yaFijo) {
      // Los deslizadores redondean; el filtro usa el tramo exacto.
      filtro.min = d;
      filtro.max = h >= 1e9 ? PRECIO_MAX : h - 0.01;
      $('f-precio-texto').textContent = `${eur(filtro.min)} – ${eur(Math.round(filtro.max))}`;
    }
    aplicarFiltros();
    lanzarOla();
  });
  // Marca el tramo cuyo rango coincide con el filtro de precio actual.
  function marcarTramoActivo() {
    zonasLey.querySelectorAll('[data-tramo]').forEach((b) => {
      const [d, h] = TRAMOS[b.dataset.tramo];
      const activo = filtro.min === d && filtro.max === (h >= 1e9 ? PRECIO_MAX : h - 0.01);
      b.classList.toggle('activa', activo);
    });
  }

  // ---- Atmósfera: pulso lento del brillo de la costa.
  if (!reducirMovimiento()) {
    const OPACIDAD_COSTA = map.getPaintProperty('costa-halo', 'line-opacity');
    setInterval(() => {
      if (document.hidden || map.getZoom() < 12) return;
      map.setPaintProperty('costa-halo', 'line-opacity', OPACIDAD_COSTA + 0.08 * Math.sin(performance.now() / 1400));
    }, 110);
  }

  // ---- Histograma de precios (en escala del deslizador)
  const lienzo = $('histograma');
  const ctx = lienzo.getContext('2d');
  const BINS = 50;
  // Cubeta de cada anuncio, calculada una vez; las cuentas solo cambian con tipo o distrito.
  const cubeta = new Uint8Array(alojs.length);
  alojs.forEach((a, k) => (cubeta[k] = Math.min(BINS - 1, Math.floor((precioASlider(a.p) / 100) * BINS))));
  let cuentas = null;
  let claveCuentas = '';
  function dibujarHistograma() {
    const claveNueva = `${filtro.distrito}|${[...filtro.tipos].sort().join(',')}`;
    if (claveNueva !== claveCuentas) {
      claveCuentas = claveNueva;
      cuentas = new Uint32Array(BINS);
      alojs.forEach((a, k) => {
        if (filtro.tipos.has(a.t) && (!filtro.distrito || a.d === filtro.distrito)) cuentas[cubeta[k]]++;
      });
    }
    const maxC = Math.max(1, ...cuentas);
    const W = lienzo.width;
    const H = lienzo.height;
    ctx.clearRect(0, 0, W, H);
    const bw = W / BINS;
    const smin = Number(fMin.value);
    const smax = Number(fMax.value);
    for (let k = 0; k < BINS; k++) {
      const h = Math.max(cuentas[k] ? 3 : 0, (Math.sqrt(cuentas[k] / maxC)) * (H - 4));
      const centro = ((k + 0.5) / BINS) * 100;
      const dentro = centro >= smin && centro <= smax;
      ctx.globalAlpha = dentro ? 0.95 : 0.18;
      ctx.fillStyle = colorPrecio(sliderAPrecio(centro));
      const x = k * bw + 1;
      const r = Math.min(3, h / 2);
      ctx.beginPath();
      ctx.roundRect(x, H - h, bw - 2, h, [r, r, 0, 0]);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // -------------------------------------------------------------
  // Hover y selección
  // -------------------------------------------------------------
  const tooltip = $('tooltip');
  const ficha = $('ficha');
  let hoverId = null;
  let seleccion = null;
  let marcadorSel = null;

  function estado(id, valores) {
    map.setFeatureState({ source: 'aloj', id }, valores);
    map.setFeatureState({ source: 'aloj-hex', id }, valores);
  }

  function htmlAloj(a, conBoton = false) {
    const estrellas = a.rat == null ? '<span class="nota">Sin valoraciones</span>' : `<span><span class="estrella">★</span> ${decimal1(a.rat)}</span>`;
    const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
    const datos = [
      plural(a.cap, 'persona', 'personas'),
      a.dorm == null ? null : plural(a.dorm, 'dorm.', 'dorm.'),
      a.ban == null ? null : `${decimal1(a.ban).replace(',0', '')} ${a.ban === 1 ? 'baño' : 'baños'}`,
    ].filter(Boolean).join(' · ');
    return `
      <div class="tt-cabecera">${ICONO_AIRBNB}<span>Anuncio de Airbnb</span><i class="tt-color" style="background:${colorPrecio(a.p)}"></i></div>
      <div class="tt-precio"><b>${eur(a.p)}</b><span>/ noche</span></div>
      <div class="tt-tipo">${escapar(nombreTipo(a.t))}</div>
      <div class="tt-distrito">${escapar(nombreDistrito(a.d))}</div>
      <div class="tt-datos">${datos}</div>
      <div class="tt-pie">${estrellas}${a.sh === 1 ? '<span class="insignia">Superhost</span>' : ''}</div>
      <div class="tt-aprox">Ubicación aproximada (±150 m)</div>
      ${conBoton ? '<div class="ficha-acciones"><button type="button" data-calcular>Calcular su precio con el modelo →</button></div>' : ''}`;
  }

  function capasPicking() {
    return map.getZoom() >= 15 ? ['aloj-columnas', 'aloj-puntos'] : ['aloj-puntos'];
  }

  function buscarEn(punto) {
    const caja = [[punto.x - 5, punto.y - 5], [punto.x + 5, punto.y + 5]];
    const capas = capasPicking().filter((c) => map.getLayer(c));
    const f = map.queryRenderedFeatures(map.getZoom() >= 15 ? punto : caja, { layers: capas });
    return f.length ? porId.get(f[0].id) : null;
  }

  let movPendiente = null;
  let tamTooltip = [240, 160];
  map.on('mousemove', (e) => {
    if (movPendiente) return;
    movPendiente = requestAnimationFrame(() => {
      movPendiente = null;
      const a = buscarEn(e.point);
      if (hoverId != null && (!a || a.i !== hoverId)) estado(hoverId, { hover: false });
      if (!a) {
        hoverId = null;
        efectos.hover(null);
        tooltip.hidden = true;
        map.getCanvas().style.cursor = efectos.golpe(e.point) ? 'pointer' : '';
        return;
      }
      if (a.i !== hoverId || tooltip.hidden) {
        if (a.i !== hoverId) {
          hoverId = a.i;
          efectos.hover(a);
          estado(a.i, { hover: true });
          tooltip.innerHTML = htmlAloj(a);
        }
        tooltip.hidden = false;
        map.getCanvas().style.cursor = 'pointer';
        tamTooltip = [tooltip.offsetWidth, tooltip.offsetHeight]; // una lectura de layout por anuncio, no por movimiento
      }
      const x = e.originalEvent.clientX;
      const y = e.originalEvent.clientY;
      const [w, h] = tamTooltip;
      const px = x + 18 + w > innerWidth ? x - w - 18 : x + 18;
      const py = Math.min(innerHeight - h - 40, Math.max(10, y - h / 2));
      tooltip.style.transform = `translate(${px}px, ${py}px)`;
    });
  });
  map.getCanvas().addEventListener('mouseleave', () => {
    if (hoverId != null) estado(hoverId, { hover: false });
    hoverId = null;
    efectos.hover(null);
    tooltip.hidden = true;
  });

  function seleccionar(a, { volar = true } = {}) {
    if (seleccion != null) estado(seleccion, { sel: false });
    seleccion = a.i;
    efectos.seleccion(a);
    estado(a.i, { sel: true });
    // El precio se dibuja sobre el logo de la columna (insignias.js), ya no en un pin aparte.
    marcadorSel?.remove();
    marcadorSel = null;
    ficha.innerHTML =
      `<button type="button" class="ficha-cerrar" aria-label="Cerrar ficha"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` +
      htmlAloj(a, true);
    ficha.hidden = false;
    abrirComo(false);
    ficha.querySelector('.ficha-cerrar').addEventListener('click', deseleccionar);
    ficha.querySelector('[data-calcular]').addEventListener('click', () => {
      activarPestana('calculadora');
      calculadora.rellenarDesde(a); // en móvil deja la hoja a media altura (ver alCalcular)
    });
    tooltip.hidden = true;
    if (volar) {
      pararVuelo();
      map.flyTo({
        center: [a.mlon, a.mlat],
        zoom: Math.max(map.getZoom(), 16.4),
        pitch: Math.max(map.getPitch(), 58),
        bearing: map.getBearing(),
        offset: esMovil() ? [0, -80] : [0, 40],
        duration: reducirMovimiento() ? 0 : 1600,
        essential: false,
      });
    }
  }

  function deseleccionar() {
    if (seleccion != null) estado(seleccion, { sel: false });
    seleccion = null;
    efectos.seleccion(null);
    marcadorSel?.remove();
    marcadorSel = null;
    ficha.hidden = true;
  }

  // Pulsar «TU VIVIENDA» lleva al resultado en el panel.
  function irAlResultado() {
    activarPestana('calculadora');
    if (esMovil()) abrirHoja(true);
    const sc = document.querySelector('.panel-scroll');
    const res = $('resultado');
    sc.scrollTo({ top: sc.scrollTop + res.getBoundingClientRect().top - sc.getBoundingClientRect().top - 8, behavior: reducirMovimiento() ? 'auto' : 'smooth' });
  }

  map.on('click', (e) => {
    const g = efectos.golpe(e.point); // etiquetas de la calculadora
    if (g === 'tuyo') return irAlResultado();
    if (g) return seleccionar(g);
    const a = buscarEn(e.point);
    if (a) seleccionar(a);
    else deseleccionar();
  });

  // -------------------------------------------------------------
  // Rótulos de zona
  // -------------------------------------------------------------
  const ZONAS = [
    ['Centro', 'CENTRO'],
    ['Este', 'ESTE'],
    ['Teatinos-Universidad', 'TEATINOS'],
    ['Churriana', 'CHURRIANA'],
    ['Carretera de Cadiz', 'CTRA. DE CÁDIZ'],
    ['Cruz De Humilladero', 'CRUZ DE HUMILLADERO'],
    ['Bailen-Miraflores', 'BAILÉN-MIRAFLORES'],
    ['Ciudad Jardin', 'CIUDAD JARDÍN'],
    ['Palma-Palmilla', 'PALMA-PALMILLA'],
    ['Puerto de la Torre', 'PUERTO DE LA TORRE'],
    ['Campanillas', 'CAMPANILLAS'],
  ];
  const marcadoresZona = ZONAS.filter(([d]) => centros[d]).map(([d, texto]) => {
    const el = document.createElement('div');
    el.className = 'zona';
    el.textContent = texto;
    el.setAttribute('aria-hidden', 'true');
    const c = centros[d];
    return { el, m: new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([c.lon, c.lat]).addTo(map) };
  });
  // Oculta los rótulos de zona fuera de su rango de zoom o si caen bajo un panel.
  const paneles = ['panel', 'como', 'ficha'].map((id) => $(id)).concat(['.esquina', '.cabecera', '.leyenda', '.acciones'].map((s) => document.querySelector(s)));
  let zonasPendiente = null;
  function actualizarZonas() {
    zonasPendiente = null;
    const z = map.getZoom();
    const fueraZoom = z > 15.3 || z < 10.8;
    // Fase de lectura (sin tocar el DOM) y después fase de escritura: así no se fuerza el layout en bucle.
    const rects = fueraZoom ? [] : paneles.filter((p) => p && !p.hidden).map((p) => p.getBoundingClientRect());
    const decision = marcadoresZona.map((zona) => {
      if (fueraZoom) return true;
      zona.ancho ||= zona.el.offsetWidth / 2 + 8;
      const pt = map.project(zona.m.getLngLat()); // el mapa ocupa toda la ventana
      // Margen extra: el texto del panel se funde con el mapa sin borde, así que dejamos aire.
      return rects.some((r) => pt.x + zona.ancho > r.left - 30 && pt.x - zona.ancho < r.right + 50 && pt.y + 20 > r.top && pt.y - 20 < r.bottom);
    });
    marcadoresZona.forEach((zona, k) => {
      if (zona.oculta !== decision[k]) zona.el.classList.toggle('oculta', (zona.oculta = decision[k]));
    });
  }
  map.on('move', () => {
    if (!zonasPendiente) zonasPendiente = requestAnimationFrame(actualizarZonas);
  });
  actualizarZonas();

  // -------------------------------------------------------------
  // Cámara: intro, vista general, vuelo por zonas
  // -------------------------------------------------------------
  function mover(opciones) {
    if (reducirMovimiento()) map.jumpTo(opciones);
    else map.flyTo({ ...opciones, essential: false });
  }

  function volarADistrito(d, extra = {}) {
    const c = centros[d];
    if (!c) return;
    const zoom = d === 'Centro' ? 15 : c.n > 200 ? 14.6 : 14.2;
    mover({ center: [c.lon, c.lat], zoom, pitch: 60, bearing: map.getBearing(), duration: 2600, offset: esMovil() ? [0, -90] : [120, 0], ...extra });
  }

  $('b-inicio').addEventListener('click', () => {
    pararVuelo();
    mover({ ...VISTA_GENERAL, duration: 2400, offset: esMovil() ? [0, -80] : [0, 0] });
  });

  const PARADAS = [
    { d: 'Centro', titulo: 'Centro', zoom: 15.4, pitch: 64, bearing: -30, texto: 'El casco histórico concentra la mayoría de los anuncios.' },
    { d: 'Este', titulo: 'Este', zoom: 14.7, pitch: 62, bearing: 35, texto: 'Malagueta, Pedregalejo y El Palo, frente al mar.' },
    { d: 'Teatinos-Universidad', titulo: 'Teatinos', zoom: 14.6, pitch: 58, bearing: -60, texto: 'Barrio universitario y residencial, con poca oferta turística.' },
    { d: 'Carretera de Cadiz', titulo: 'Carretera de Cádiz', zoom: 14.8, pitch: 62, bearing: 140, texto: 'Huelin y la playa de la Misericordia.' },
    { d: 'Churriana', titulo: 'Churriana', zoom: 14.4, pitch: 58, bearing: 70, texto: 'Junto al aeropuerto, más casas y menos pisos.' },
  ];
  let vueloActivo = false;
  let temporizadorVuelo = null;
  const rotulo = $('rotulo');

  function pararVuelo() {
    if (!vueloActivo) return;
    vueloActivo = false;
    clearTimeout(temporizadorVuelo);
    map.stop();
    rotulo.hidden = true;
    $('b-vuelo').setAttribute('aria-pressed', 'false');
    $('b-vuelo').querySelector('span').textContent = 'Vuelo por Málaga';
    $('b-vuelo').setAttribute('aria-label', 'Vuelo por Málaga');
  }

  function iniciarVuelo() {
    deseleccionar();
    vueloActivo = true;
    $('b-vuelo').setAttribute('aria-pressed', 'true');
    $('b-vuelo').querySelector('span').textContent = 'Detener vuelo';
    $('b-vuelo').setAttribute('aria-label', 'Detener vuelo');
    let k = 0;
    const siguiente = () => {
      if (!vueloActivo) return;
      if (k >= PARADAS.length) {
        pararVuelo();
        mover({ ...VISTA_GENERAL, duration: 3000 });
        return;
      }
      const parada = PARADAS[k];
      const c = centros[parada.d];
      const stats = mediana(filtrados.filter((a) => a.d === parada.d).map((a) => a.p));
      const n = filtrados.filter((a) => a.d === parada.d).length;
      rotulo.innerHTML = `<span class="mono">VUELO · ${String(k + 1).padStart(2, '0')} / ${String(PARADAS.length).padStart(2, '0')}</span>
        <b>${escapar(parada.titulo)}</b>
        <span class="det">${num(n)} anuncios · mediana ${stats == null ? '—' : eur(stats)} / noche</span>
        <span class="det" style="display:block">${escapar(parada.texto)}</span>
        <div class="barra-vuelo"><i></i></div>`;
      rotulo.hidden = false;
      const dur = reducirMovimiento() ? 0 : 5200;
      const pausa = reducirMovimiento() ? 4500 : 2200;
      const barra = rotulo.querySelector('.barra-vuelo i');
      barra.style.transition = `width ${dur + pausa}ms linear`;
      requestAnimationFrame(() => requestAnimationFrame(() => (barra.style.width = '100%')));
      mover({ center: [c.lon, c.lat], zoom: parada.zoom, pitch: parada.pitch, bearing: parada.bearing, duration: dur, curve: 1.3, offset: esMovil() ? [0, -90] : [0, 30] });
      k++;
      if (reducirMovimiento()) temporizadorVuelo = setTimeout(siguiente, pausa);
      else map.once('moveend', () => { if (vueloActivo) temporizadorVuelo = setTimeout(siguiente, pausa); });
    };
    siguiente();
  }

  $('b-vuelo').addEventListener('click', () => (vueloActivo ? pararVuelo() : iniciarVuelo()));
  // Cualquier interacción del usuario con el mapa detiene el vuelo.
  for (const ev of ['mousedown', 'touchstart', 'wheel']) map.getCanvas().addEventListener(ev, pararVuelo, { passive: true });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (como.classList.contains('abierto')) return abrirComo(false);
      pararVuelo();
      if (!ficha.hidden) deseleccionar();
      else if (modoComparables) calculadora.limpiar();
    }
  });

  // -------------------------------------------------------------
  // Calculadora: resaltar comparables en el mapa
  // -------------------------------------------------------------
  let comparablesIds = [];

  function limpiarComparables() {
    for (const id of comparablesIds) estado(id, { comp: false });
    comparablesIds = [];
    efectos.etiquetasCalc(null);
    $('aviso-calc').hidden = true;
    document.body.classList.remove('modo-calc');
    if (!modoComparables) return;
    modoComparables = false;
    map.setPaintProperty('aloj-puntos', 'circle-color', expresionColorAloj(false));
    map.setPaintProperty('aloj-columnas', 'fill-extrusion-color', expresionColorAloj(false));
    map.setPaintProperty('aloj-puntas', 'fill-extrusion-color', expresionColorPunta(false));
    map.setPaintProperty('aloj-halo', 'circle-opacity', OPACIDAD_HALO);
    map.setPaintProperty('aloj-brillo', 'circle-opacity', OPACIDAD_BRILLO);
    repintarEdificios(true);
  }
  let modoComparables = false;
  let comparablesActuales = [];
  const OPACIDAD_HALO = map.getPaintProperty('aloj-halo', 'circle-opacity');
  const OPACIDAD_BRILLO = map.getPaintProperty('aloj-brillo', 'circle-opacity');

  const calculadora = iniciarCalculadora({
    modelo,
    alojs,
    alCalcular({ entrada, precio, comparables, volar }) {
      limpiarComparables();
      // Asegura que los comparables no queden ocultos por los filtros.
      if (filtrados.length !== alojs.length) $('f-reset').click();
      comparablesIds = comparables.map((a) => a.i);
      for (const id of comparablesIds) estado(id, { comp: true });
      modoComparables = true;
      map.setPaintProperty('aloj-puntos', 'circle-color', expresionColorAloj(true));
      map.setPaintProperty('aloj-columnas', 'fill-extrusion-color', expresionColorAloj(true));
      map.setPaintProperty('aloj-puntas', 'fill-extrusion-color', expresionColorPunta(true));
      map.setPaintProperty('aloj-halo', 'circle-opacity', 0.06);
      map.setPaintProperty('aloj-brillo', 'circle-opacity', 0.12);
      lanzarOla();
      // Los edificios se pintan solo con los anuncios comparables.
      comparablesActuales = comparables;
      repintarEdificios(true);

      $('ac-n').textContent = num(comparables.length);
      $('ac-donde').textContent = `en ${nombreDistrito(entrada.distrito)}`;
      $('aviso-calc').hidden = false;
      document.body.classList.add('modo-calc');

      const c = centros[entrada.distrito];
      if (!c) return;
      // Etiqueta dorada con el precio del modelo en el centro del distrito (asunción del modelo) y, sobre la punta
      // de cada columna, el precio de los comparables. Se dibujan en el canvas de insignias.js.
      // Hasta 6 comparables más cercanos al centro del distrito, con su precio.
      const kx = Math.cos((c.lat * Math.PI) / 180);
      // Se eligen los más cercanos al centro, pero separados entre sí y del centro (~140 m / ~120 m):
      // así ninguna etiqueta tapa a la dorada ni a otra.
      const aM = (a, b) => Math.hypot((a.lon - b.lon) * kx, a.lat - b.lat) * 111320;
      const cerca = [];
      const ordenados = comparables
        .map((a) => ({ a, d: aM(a, c) }))
        .sort((x, y) => x.d - y.d);
      for (const x of ordenados) {
        if (cerca.length >= 6) break;
        if (x.d < 140) continue;
        if (cerca.some((y) => aM(x.a, y) < 120)) continue;
        cerca.push(x.a);
      }
      efectos.etiquetasCalc({ tuyo: { mlon: c.lon, mlat: c.lat, p: precio, i: -1 }, comps: cerca });
      if (volar) {
        if (esMovil()) abrirHoja(true, true);
        pararVuelo();
        deseleccionar();
        const zoomObj = entrada.distrito === 'Centro' ? 15.6 : comparables.length > 30 ? 14.9 : 14.4;
        mover({ center: [c.lon, c.lat], zoom: zoomObj, pitch: 60, bearing: map.getBearing(), duration: 2800, offset: esMovil() ? [0, -140] : [140, 30] });
      }
    },
    alLimpiar: limpiarComparables,
  });
  $('ac-salir').addEventListener('click', () => calculadora.limpiar());

  // -------------------------------------------------------------
  // Pestañas, hoja inferior (móvil) y "Cómo funciona"
  // -------------------------------------------------------------
  const pestanas = [...document.querySelectorAll('[role="tab"]')];
  function activarPestana(nombre, foco = false) {
    for (const t of pestanas) {
      const activa = t.id === `tab-${nombre}`;
      t.setAttribute('aria-selected', String(activa));
      t.tabIndex = activa ? 0 : -1;
      $(t.getAttribute('aria-controls')).hidden = !activa;
      if (activa && foco) t.focus();
    }
    document.querySelector('.panel-scroll').scrollTop = 0;
  }
  pestanas.forEach((t, k) => {
    t.addEventListener('click', () => {
      activarPestana(t.id.replace('tab-', ''));
      if (esMovil()) abrirHoja(true);
    });
    t.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      let j = e.key === 'ArrowRight' ? k + 1 : e.key === 'ArrowLeft' ? k - 1 : e.key === 'Home' ? 0 : pestanas.length - 1;
      j = (j + pestanas.length) % pestanas.length;
      activarPestana(pestanas[j].id.replace('tab-', ''), true);
    });
  });

  const panel = $('panel');
  const asa = panel.querySelector('.panel-asa');
  // media = true: la hoja se queda a media altura para ver a la vez el resultado y el mapa.
  function abrirHoja(abrir, media = false) {
    panel.classList.toggle('abierto', abrir);
    panel.classList.toggle('media', abrir && media);
    asa.setAttribute('aria-expanded', String(abrir));
    asa.setAttribute('aria-label', abrir ? 'Contraer panel' : 'Expandir panel');
  }
  asa.addEventListener('click', () => abrirHoja(!panel.classList.contains('abierto')));
  // Arrastre de la hoja con el dedo.
  let arrastre = null;
  asa.addEventListener('pointerdown', (e) => {
    if (!esMovil()) return;
    arrastre = { y0: e.clientY, abierto: panel.classList.contains('abierto'), media: panel.classList.contains('media'), base: new DOMMatrix(getComputedStyle(panel).transform).m42, movido: false };
    asa.setPointerCapture(e.pointerId);
  });
  asa.addEventListener('pointermove', (e) => {
    if (!arrastre) return;
    const dy = e.clientY - arrastre.y0;
    if (Math.abs(dy) > 6) arrastre.movido = true;
    if (!arrastre.movido) return;
    panel.classList.add('arrastrando');
    const alto = panel.offsetHeight;
    const peek = parseFloat(getComputedStyle(panel).getPropertyValue('--peek')) || 150;
    const y = Math.min(alto - peek, Math.max(0, arrastre.base + dy));
    panel.style.transform = `translateY(${y}px)`;
  });
  asa.addEventListener('pointerup', (e) => {
    if (!arrastre) return;
    panel.classList.remove('arrastrando');
    panel.style.transform = '';
    if (arrastre.movido) {
      const dy = e.clientY - arrastre.y0;
      if (arrastre.media) abrirHoja(dy < 60, dy > -60); // arriba: entera; abajo: cerrada; poco: sigue a media
      else abrirHoja(arrastre.abierto ? dy < 60 : dy < -60);
      e.preventDefault();
    }
    const movido = arrastre.movido;
    arrastre = null;
    if (movido) asa.addEventListener('click', (ev) => ev.stopImmediatePropagation(), { once: true, capture: true });
  });

  // Pie con atribuciones: dentro de la hoja en móvil.
  const pie = document.querySelector('.creditos');
  const huecoMovil = document.querySelector('.panel-pie-movil');
  const mq = window.matchMedia('(max-width: 820px)');
  const colocarPie = () => {
    if (mq.matches) huecoMovil.appendChild(pie);
    else document.body.appendChild(pie);
  };
  mq.addEventListener('change', colocarPie);
  colocarPie();

  // "Cómo funciona": panel lateral a toda altura.
  const como = $('como');
  const abridores = [...document.querySelectorAll('[data-abrir-como]')];
  let ultimoAbridor = abridores[0];
  const comoFondo = document.querySelector('.como-fondo');
  function abrirComo(abrir) {
    const estaba = como.classList.contains('abierto');
    if (estaba === abrir) return;
    abridores.forEach((b) => b.setAttribute('aria-expanded', String(abrir)));
    como.classList.toggle('abierto', abrir);
    como.setAttribute('aria-hidden', String(!abrir));
    comoFondo.hidden = !abrir;
    // El foco entra en el panel cuando ya es visible y vuelve al enlace al cerrar.
    if (abrir) setTimeout(() => como.querySelector('.cerrar').focus(), 60);
    else ultimoAbridor.focus();
  }
  abridores.forEach((b) => b.addEventListener('click', () => { ultimoAbridor = b; abrirComo(true); }));
  document.querySelectorAll('[data-cerrar-como]').forEach((el) => el.addEventListener('click', () => abrirComo(false)));

  // -------------------------------------------------------------
  // Primer pintado e intro cinematográfica
  // -------------------------------------------------------------
  aplicarFiltros();
  bienvenida.progreso(100, 'Listo.');
  await new Promise((res) => setTimeout(res, 250));
  bienvenida.ocultar();

  const offsetIntro = esMovil() ? [0, -90] : [110, 20];
  if (reducirMovimiento()) {
    map.jumpTo({ ...VISTA_INTRO });
  } else {
    map.flyTo({ ...VISTA_INTRO, offset: offsetIntro, duration: 7000, curve: 1.25, essential: false, easing: (t) => 1 - Math.pow(1 - t, 3) });
  }
}

iniciar();
