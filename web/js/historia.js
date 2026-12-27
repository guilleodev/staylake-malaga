// «Vuela por Málaga»: cinco hallazgos contados con la cámara, los anuncios resaltados y una cifra.
// En cada capítulo todo arranca a la vez (texto, cifra contando, círculo y vuelo); al llegar, la cámara gira despacio.
// Todas las cifras se calculan aquí a partir de los anuncios y del modelo: no hay números escritos a mano.
import { colorPrecio, num, eur, mediana, reducirMovimiento, esMovil, escapar } from './util.js';

const PLAZA = { lat: 36.7213, lon: -4.4214 }; // plaza de la Constitución
const MALAGUETA = { lat: 36.7195, lon: -4.4085 };
const FOCO_PALMA = { lat: 36.7305, lon: -4.427 }; // donde se acumulan los anuncios de Palma-Palmilla

const VUELO = 3600; // ms hasta llegar
const RELEVO = 0.6; // momento del revelado (0 a 1) en que «primero» deja paso a la lista definitiva
const REVELADO = 1300; // ms de la cifra contando y el círculo creciendo
const GIRO = 4; // grados por segundo mientras se lee

const METROS_GRADO = 111320;
// Distancia en metros (aproximación plana, de sobra a escala de ciudad).
const metros = (a, b) =>
  Math.hypot((a.lon - b.lon) * Math.cos((b.lat * Math.PI) / 180), a.lat - b.lat) * METROS_GRADO;
const med = (lista) => mediana(lista.map((a) => a.p));
const pct = (parte, total) => (parte / total) * 100;
const porciento = (v) => `${num(Math.round(v))} %`;

export function crearCapitulos(alojs, modelo) {
  const aUnKm = alojs.filter((a) => metros(a, PLAZA) <= 1000);
  const enteras = alojs.filter((a) => a.t === 'Entire home/apt');
  const habitaciones = alojs.filter((a) => a.t === 'Private room');
  const compartidas = alojs.filter((a) => a.t === 'Shared room');
  const playa = alojs.filter((a) => metros(a, MALAGUETA) <= 400);
  const palma = alojs.filter((a) => a.d === 'Palma-Palmilla');
  const foco = palma.filter((a) => metros(a, FOCO_PALMA) <= 300);
  const restoPalma = palma.filter((a) => metros(a, FOCO_PALMA) > 300);

  // El mismo ejemplo con el que se abre la calculadora.
  const ejemplo = modelo.predecir({
    distrito: 'Centro', tipo_alojamiento: 'Entire home/apt', capacidad: 4, dormitorios: 2, banos: 1, es_superhost: 0, puntuacion: 4.7,
  });

  const barraPrecio = (nombre, v) => ({ nombre, v, texto: eur(v), color: colorPrecio(v) });
  const barraCuenta = (nombre, lista, color) => ({ nombre, v: lista.length, texto: num(lista.length), color });

  return [
    {
      titulo: 'Todo pasa en el mismo sitio',
      valor: pct(aUnKm.length, alojs.length),
      formato: porciento,
      texto: `de los anuncios está a menos de 1 km de la plaza de la Constitución: ${num(aUnKm.length)} de ${num(alojs.length)}.`,
      primero: [], // la ciudad en gris hasta que crece el círculo
      lista: aUnKm,
      marca: { ...PLAZA, nombre: 'Plaza de la Constitución' },
      circulo: { ...PLAZA, radio: 1000 },
      encender: true, // los anuncios se encienden según los alcanza el círculo
      camara: { centro: PLAZA, zoom: 14.6, zoomMovil: 13.6, pitch: 56, bearing: -30 },
      duracion: 6500,
    },
    {
      titulo: `${Math.round(pct(enteras.length, alojs.length) / 10)} de cada 10 son viviendas enteras`,
      valor: pct(enteras.length, alojs.length),
      formato: porciento,
      texto: 'de los anuncios alquila la vivienda completa. Las habitaciones son la excepción.',
      barras: [
        barraCuenta('Viviendas enteras', enteras, '#e6edf7'),
        barraCuenta('Habitaciones privadas', habitaciones, '#8592ab'),
        barraCuenta('Habitaciones compartidas', compartidas, '#8592ab'),
      ],
      primero: [...habitaciones, ...compartidas], // un instante solo las habitaciones y, de golpe, las viviendas
      lista: enteras,
      camara: { centro: PLAZA, zoom: 15.3, zoomMovil: 15, pitch: 62, bearing: 25 },
      duracion: 6500,
    },
    {
      titulo: 'La Malagueta, junto al mar',
      valor: med(playa),
      formato: eur,
      color: colorPrecio(med(playa)),
      texto: `es el precio mediano por noche alrededor de la playa (${num(playa.length)} anuncios).`,
      barras: [barraPrecio('La Malagueta', med(playa)), barraPrecio('Toda Málaga', med(alojs))],
      lista: playa,
      marca: { ...MALAGUETA, nombre: 'La Malagueta' },
      camara: { centro: MALAGUETA, zoom: 16, zoomMovil: 15.4, pitch: 68, bearing: -60 },
      duracion: 6500,
    },
    {
      titulo: 'El dato que engaña',
      valor: med(palma),
      formato: eur,
      color: colorPrecio(med(palma)),
      texto: `Palma-Palmilla parece más cara que el Centro. Pero el ${porciento(pct(foco.length, palma.length))} de sus anuncios está en una sola zona, al sur del distrito.`,
      barras: [barraPrecio('En esa zona', med(foco)), barraPrecio('Resto del distrito', med(restoPalma))],
      lista: palma,
      marca: { ...FOCO_PALMA, nombre: `${porciento(pct(foco.length, palma.length))} de los anuncios` },
      circulo: { ...FOCO_PALMA, radio: 300 },
      camara: { centro: { lat: FOCO_PALMA.lat + 0.002, lon: FOCO_PALMA.lon }, zoom: 15, zoomMovil: 14.6, pitch: 58, bearing: 0 },
      duracion: 8500,
    },
    {
      titulo: '¿Cuánto cuesta una noche en Málaga?',
      valor: ejemplo,
      formato: eur,
      color: colorPrecio(ejemplo),
      texto: 'Piso para 4 personas en el Centro, con 2 dormitorios. Lo calcula un modelo que ha aprendido de miles de anuncios reales.',
      nota: `De media se desvía unos ${eur(modelo.mae)}.`,
      boton: 'Prueba con otra zona',
      lista: alojs, // toda la ciudad a color
      camara: { centro: { lat: 36.7195, lon: -4.4205 }, zoom: 15, zoomMovil: 14.8, pitch: 62, bearing: -28 },
      duracion: 6500,
    },
  ];
}

// ---------- Marcas sobre el mapa: círculo y haz de luz con nombre ----------
function crearMarcas(map) {
  // El círculo es un SVG encima del mapa, proyectado en cada fotograma: así crece sin rehacer teselas.
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'h-circulo');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<path class="h-circulo-luz"/><path class="h-circulo-borde"/>';
  map.getCanvasContainer().appendChild(svg);
  let anillo = null;

  function dibujar() {
    if (!anillo) return;
    const d = `M${anillo.map((p) => { const q = map.project(p); return `${q.x.toFixed(1)} ${q.y.toFixed(1)}`; }).join('L')}Z`;
    for (const p of svg.children) p.setAttribute('d', d);
  }
  map.on('move', dibujar);
  map.on('resize', dibujar);

  const el = document.createElement('div');
  el.className = 'h-marca';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<div class="h-marca-caja"><span></span><i></i></div>';
  const marcador = new maplibregl.Marker({ element: el, anchor: 'bottom' });

  function circulo(c, factor = 1) {
    if (!c || factor <= 0) {
      anillo = null;
      for (const p of svg.children) p.removeAttribute('d');
      return;
    }
    const r = (c.radio * factor) / METROS_GRADO;
    const kx = Math.cos((c.lat * Math.PI) / 180);
    anillo = Array.from({ length: 96 }, (_, k) => {
      const t = (k / 96) * 2 * Math.PI;
      return [c.lon + (r * Math.cos(t)) / kx, c.lat + r * Math.sin(t)];
    });
    dibujar();
  }

  function marca(m) {
    marcador.remove();
    if (!m) return;
    el.querySelector('span').textContent = m.nombre;
    marcador.setLngLat([m.lon, m.lat]).addTo(map);
  }

  return { circulo, marca };
}

// resaltar(lista | null): colorea solo esos anuncios (null = quitar el resaltado).
// alEmpezar / alTerminar / alCalcular: avisos a la aplicación.
export function crearHistoria({ map, alojs, modelo, resaltar, alEmpezar, alTerminar, alCalcular }) {
  const $ = (id) => document.getElementById(id);
  const caja = $('historia');
  const contenido = $('h-contenido');
  const tramos = $('h-tramos');
  const bPausa = $('h-pausa');
  const bAnterior = $('h-anterior');
  const bSiguiente = $('h-siguiente');
  const capitulos = crearCapitulos(alojs, modelo);
  const marcas = crearMarcas(map);
  const ultimo = capitulos.length - 1;

  let activa = false;
  let pausada = false;
  let actual = 0;
  let turno = 0; // cambia en cada vuelo: descarta las llegadas de vuelos anteriores
  let animRevelado = null;

  tramos.innerHTML = capitulos
    .map((c, k) => `<button type="button" data-cap="${k}" aria-label="Capítulo ${k + 1}: ${escapar(c.titulo)}"><i style="--duracion:${c.duracion}ms"></i></button>`)
    .join('');

  function volar(c, duracion, alLlegar) {
    const mio = ++turno;
    const { centro, zoom, zoomMovil, pitch, bearing } = c.camara;
    const movil = esMovil();
    const opciones = { center: [centro.lon, centro.lat], zoom: movil ? zoomMovil : zoom, pitch, bearing, offset: movil ? [0, -130] : [150, 0] };
    const llegar = () => {
      if (activa && mio === turno) alLlegar();
    };
    if (reducirMovimiento()) {
      map.jumpTo(opciones);
      return llegar();
    }
    map.flyTo({ ...opciones, duration: duracion, curve: 1.35, essential: false });
    map.once('moveend', llegar);
  }

  // Giro lento alrededor del lugar del capítulo mientras se lee.
  function girar(c) {
    if (pausada || reducirMovimiento()) return;
    const ms = actual === ultimo ? 45000 : c.duracion;
    map.easeTo({
      bearing: map.getBearing() + (GIRO * ms) / 1000,
      around: [c.camara.centro.lon, c.camara.centro.lat],
      duration: ms,
      easing: (t) => t,
      essential: false,
    });
  }

  function ponerPausa(si) {
    pausada = si;
    caja.classList.toggle('pausada', si);
    bPausa.setAttribute('aria-label', si ? 'Continuar el vuelo' : 'Pausar el vuelo');
  }

  function pintar(c) {
    const maximo = c.barras ? Math.max(...c.barras.map((b) => b.v)) : 0;
    const barras = (c.barras || [])
      .map((b) => `<div class="h-barra"><span>${escapar(b.nombre)}</span><b>${escapar(b.texto)}</b><i style="width:${Math.max(1, (b.v / maximo) * 100)}%;background:${b.color}"></i></div>`)
      .join('');
    contenido.innerHTML = `<h2>${escapar(c.titulo)}</h2>
      <div class="h-cifra" style="color:${c.color || 'inherit'}">${escapar(c.formato(c.valor))}</div>
      <p>${escapar(c.texto)}</p>
      ${barras ? `<div class="h-barras">${barras}</div>` : ''}
      ${c.nota ? `<p class="h-nota">${escapar(c.nota)}</p>` : ''}
      ${c.boton ? `<button type="button" class="h-calcular" data-h-calcular>${escapar(c.boton)}</button>` : ''}`;
    // Para lectores de pantalla: el texto entero de una vez, sin la cifra contando.
    $('h-voz').textContent = `${c.titulo}. ${c.formato(c.valor)} ${c.texto}`;
  }

  // La cifra cuenta desde cero y el círculo crece a la vez, mientras la cámara ya vuela.
  function revelar(c) {
    const poco = reducirMovimiento();
    resaltar(poco || !c.primero ? c.lista : c.primero);
    let relevado = poco || !c.primero || c.encender;
    marcas.marca(c.marca);
    const cifra = contenido.querySelector('.h-cifra');
    cancelAnimationFrame(animRevelado);
    if (poco) return marcas.circulo(c.circulo);
    const t0 = performance.now();
    let siguienteTanda = 0;
    const paso = (ahora) => {
      const t = Math.min(1, Math.max(0, (ahora - t0) / REVELADO));
      const e = 1 - (1 - t) ** 3;
      cifra.textContent = c.formato(c.valor * e);
      if (c.circulo) marcas.circulo(c.circulo, e);
      if (c.encender && (t === 1 || ahora >= siguienteTanda)) {
        siguienteTanda = ahora + 160; // por tandas: encender miles de anuncios en cada fotograma sería caro
        resaltar(t === 1 ? c.lista : c.lista.filter((a) => metros(a, c.circulo) <= c.circulo.radio * e));
      }
      if (!relevado && t >= RELEVO) {
        relevado = true;
        resaltar(c.lista);
      }
      if (t < 1) animRevelado = requestAnimationFrame(paso);
    };
    paso(t0);
  }

  function ir(k) {
    actual = k;
    const c = capitulos[k];
    cancelAnimationFrame(animRevelado);
    marcas.marca(null);
    marcas.circulo(null);
    pintar(c);
    [...tramos.children].forEach((b, j) => {
      b.classList.toggle('hecho', j < k);
      b.classList.remove('actual');
      if (j === k) {
        void b.offsetWidth; // reinicia la animación de la barra al repetir capítulo
        b.classList.add('actual');
        b.setAttribute('aria-current', 'step');
      } else b.removeAttribute('aria-current');
    });
    bAnterior.disabled = k === 0;
    bSiguiente.disabled = k === ultimo;
    // Con movimiento reducido no avanza sola: se pasa de capítulo con los botones.
    ponerPausa(reducirMovimiento());
    revelar(c);
    volar(c, VUELO, () => girar(c));
  }

  function empezar() {
    if (activa) return;
    alEmpezar();
    activa = true;
    caja.hidden = false;
    document.body.classList.add('modo-historia');
    ir(0);
  }

  function terminar() {
    if (!activa) return;
    activa = false;
    turno++;
    cancelAnimationFrame(animRevelado);
    map.stop();
    marcas.marca(null);
    marcas.circulo(null);
    caja.hidden = true;
    document.body.classList.remove('modo-historia');
    resaltar(null);
    alTerminar();
  }

  function pausar() {
    if (!activa || pausada) return;
    ponerPausa(true);
    map.stop();
  }

  function continuar() {
    if (reducirMovimiento()) return actual < ultimo && ir(actual + 1);
    ponerPausa(false);
    const c = capitulos[actual];
    volar(c, 1600, () => girar(c)); // vuelve al encuadre si se ha movido el mapa
  }

  // La barra del capítulo es el reloj: al llenarse, pasa al siguiente. El último se queda en pantalla.
  tramos.addEventListener('animationend', () => {
    if (activa && !pausada && actual < ultimo) ir(actual + 1);
  });
  tramos.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cap]');
    if (b) ir(Number(b.dataset.cap));
  });
  bAnterior.addEventListener('click', () => actual > 0 && ir(actual - 1));
  bSiguiente.addEventListener('click', () => actual < ultimo && ir(actual + 1));
  bPausa.addEventListener('click', () => (pausada ? continuar() : pausar()));
  $('h-cerrar').addEventListener('click', terminar);
  contenido.addEventListener('click', (e) => {
    if (!e.target.closest('[data-h-calcular]')) return;
    terminar();
    alCalcular();
  });

  return { empezar, terminar, pausar, activa: () => activa };
}
