// Logo de Airbnb sobre la punta de cada columna + animaciones de hover y de selección.
// Todo se dibuja en un canvas encima del mapa: cada punto 3D (la punta, las esquinas del hexágono,
// los anillos) se proyecta a pantalla con la misma cámara que usa MapLibre, perspectiva incluida,
// así que nada se descoloca con el zoom, la inclinación ni la distancia.
import { ICONO_AIRBNB, eur } from './util.js';

const ROJO_AIRBNB = '#ff5a5f';
const ZOOM_APARECE = 15.9; // los logos empiezan a verse
const ZOOM_PLENO = 16.4; // ya opacos
const ZOOM_EFECTOS = 15.2; // las columnas ya tienen su altura completa
const LOGO_PX = 15; // tamaño del logo en pantalla
const SOBRE_PUNTA = 9; // px entre la punta de la columna y el centro del logo
const M_POR_GRADO = 40075016.686; // circunferencia terrestre (m)
const R_HEX = 3.2; // radio de la columna (m), igual que en main.js
const R_FUNDA = 4.6; // radio de la "funda" luminosa que rodea a la columna (m)

// Misma altura que usa la capa de columnas (ALTURA_COLUMNA en mapa.js): sube desde el tejado (o el suelo)
// 10 m + 0,1 m por euro, multiplicada por el factor de la ola de entrada (0 = recién nacida, 1 = completa).
const alturaColumna = (a, tejado, f = 1) => {
  const base = tejado ?? 0;
  const cima = (tejado ?? 30) + 10 + Math.min(a.p, 600) * 0.1;
  return base + (cima - base) * f;
};
const suave = (t) => 1 - (1 - t) ** 3; // easeOutCubic

// Logo con un contorno oscuro fino (sin fondo), para que el rojo se lea sobre columnas naranjas.
function crearSprite() {
  const trazo = new Path2D(ICONO_AIRBNB.match(/ d="([^"]+)"/)[1]);
  const lado = LOGO_PX + 4; // margen para el contorno
  const k = 4; // resolución interna
  const c = document.createElement('canvas');
  c.width = c.height = lado * k;
  const x = c.getContext('2d');
  const esc = (LOGO_PX * k) / 24;
  x.translate((lado * k) / 2 - 12 * esc, (lado * k) / 2 - 12 * esc);
  x.scale(esc, esc);
  x.lineJoin = 'round';
  x.lineWidth = 2.4; // unidades del logo (24): medio píxel de contorno por fuera
  x.strokeStyle = 'rgba(7, 11, 20, 0.85)';
  x.stroke(trazo);
  x.fillStyle = ROJO_AIRBNB;
  x.fill(trazo);
  return { c, lado };
}

/**
 * @param map        mapa de MapLibre
 * @param lienzo     <canvas> que cubre la ventana, encima del mapa
 * @param lista      () => anuncios a dibujar (filtrados, o los comparables)
 * @param tejado     (i) => altura del tejado del edificio del anuncio i (m) o undefined
 * @returns { dibujar, hover(a|null), seleccion(a|null) }
 */
export function crearInsignias(map, lienzo, lista, tejado) {
  const ctx = lienzo.getContext('2d');
  const sprite = crearSprite();
  const t = map.transform;
  let ancho = 0;
  let alto = 0;
  let dpr = 1;

  function ajustar() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    ancho = innerWidth;
    alto = innerHeight;
    lienzo.width = Math.round(ancho * dpr);
    lienzo.height = Math.round(alto * dpr);
  }
  ajustar();
  window.addEventListener('resize', () => {
    ajustar();
    dibujar();
  });

  // ---- Estado de las animaciones: cada anuncio con efecto lleva un valor v (0 → 1) que se acerca a su objetivo.
  const estados = new Map(); // id -> { a, v, objetivo }
  let hoverId = null;
  let selId = null;
  let t0Sel = 0; // instante de la selección (para los anillos)
  let ultimo = performance.now();
  let olaG = 2; // ola de entrada (2 = completa); la fija main.js
  const factor = (a) => Math.max(0, Math.min(1, (olaG - (a.r ?? 0) * 0.6) / 0.4)); // igual que FACTOR_OLA en mapa.js
  const reducir = matchMedia('(prefers-reduced-motion: reduce)').matches; // sin ondas, pulsos ni rebotes

  function poner(a, objetivo) {
    let e = estados.get(a.i);
    if (!e) estados.set(a.i, (e = { a, v: 0, objetivo }));
    e.objetivo = objetivo;
  }
  function objetivoDe(id) {
    return id === selId || id === hoverId ? 1 : 0;
  }

  function hover(a) {
    const previo = hoverId;
    hoverId = a ? a.i : null;
    if (previo != null && previo !== hoverId && estados.has(previo)) estados.get(previo).objetivo = objetivoDe(previo);
    if (a) poner(a, 1);
    map.triggerRepaint();
  }
  function seleccion(a) {
    const previo = selId;
    selId = a ? a.i : null;
    t0Sel = performance.now();
    if (previo != null && previo !== selId && estados.has(previo)) estados.get(previo).objetivo = objetivoDe(previo);
    if (a) poner(a, 1);
    map.triggerRepaint();
  }

  // ---- Geometría 3D → pantalla
  const kMerc = (a) => 1 / (M_POR_GRADO * Math.cos((a.mlat * Math.PI) / 180)); // mercator por metro
  function mercator(a) {
    return (a._mc ||= maplibregl.MercatorCoordinate.fromLngLat([a.mlon, a.mlat]));
  }
  // Punto a (dx, dy) metros (este, norte) del anuncio y a una altura dada.
  function punto(a, dx, dy, alt) {
    const mc = mercator(a);
    const k = kMerc(a);
    return t.coordinatePoint({ x: mc.x + dx * k, y: mc.y - dy * k }, alt);
  }
  function poligono(a, radio, alt, lados = 6) {
    const pts = [];
    for (let k = 0; k < lados; k++) {
      const ang = (2 * Math.PI * k) / lados + (lados === 6 ? Math.PI / 6 : 0);
      pts.push(punto(a, radio * Math.cos(ang), radio * Math.sin(ang), alt));
    }
    return pts;
  }
  function trazar(pts) {
    ctx.beginPath();
    pts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
  }

  // ---- Efectos
  // Funda luminosa: un prisma hexagonal que sube desde el tejado hasta la punta, con brillo.
  function dibujarFunda(a, v, color, ahora) {
    const base = tejado(a.i) ?? 0;
    const cima = alturaColumna(a, tejado(a.i), factor(a));
    const h = base + (cima + 2 - base) * suave(Math.min(1, v));
    const pulso = a.i === selId && !reducir ? 0.75 + 0.25 * Math.sin(ahora / 260) : 1;
    const abajo = poligono(a, R_FUNDA, base);
    const arriba = poligono(a, R_FUNDA, h);
    ctx.save();
    ctx.globalAlpha = Math.min(1, v * 1.4) * pulso;
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    ctx.beginPath(); // aristas verticales
    for (let k = 0; k < 6; k++) {
      ctx.moveTo(abajo[k].x, abajo[k].y);
      ctx.lineTo(arriba[k].x, arriba[k].y);
    }
    ctx.stroke();
    trazar(arriba); // anillo superior
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.globalAlpha *= 0.22; // tapa translúcida
    ctx.fill();
    ctx.restore();
  }

  // Ondas que salen del pie de la columna seleccionada.
  function dibujarOndas(a, ahora) {
    if (reducir) return;
    const alt = tejado(a.i) ?? 0;
    const T = 1900; // duración de una onda (ms)
    const desde = ahora - t0Sel;
    ctx.save();
    ctx.strokeStyle = ROJO_AIRBNB;
    ctx.shadowColor = ROJO_AIRBNB;
    ctx.shadowBlur = 10;
    for (let k = 0; k < 3; k++) {
      const retraso = k * (T / 3);
      if (desde < retraso) continue;
      const fase = ((desde - retraso) % T) / T;
      const radio = 4 + suave(fase) * 30;
      ctx.globalAlpha = (1 - fase) ** 1.6 * (desde < T ? 1 : 0.75);
      ctx.lineWidth = 0.8 + (1 - fase) * 2.2;
      trazar(poligono(a, radio, alt, 40));
      ctx.stroke();
    }
    ctx.restore();
  }

  // Logo ampliado, con rebote al aparecer y brillo.
  function dibujarLogo(a, v, ahora) {
    const sel = a.i === selId;
    const rebote = sel && !reducir ? Math.sin(Math.min(1, (ahora - t0Sel) / 500) * Math.PI) * 0.35 : 0; // salto al hacer clic
    const respira = sel && !reducir ? 0.05 * Math.sin(ahora / 320) : 0;
    const escala = 1 + 0.55 * suave(Math.min(1, v)) + rebote + respira;
    const p = punto(a, 0, 0, alturaColumna(a, tejado(a.i), factor(a)));
    const lado = sprite.lado * escala;
    const sube = 6 * suave(Math.min(1, v)) + rebote * 14;
    ctx.save();
    ctx.shadowColor = sel ? 'rgba(255, 90, 95, 0.95)' : 'rgba(255, 255, 255, 0.9)';
    ctx.shadowBlur = 12 * v;
    const arriba = p.y - SOBRE_PUNTA * escala - sube - lado / 2; // borde superior del logo
    ctx.drawImage(sprite.c, p.x - lado / 2, arriba, lado, lado);
    ctx.restore();
    if (sel) dibujarPrecio(a, p.x, arriba, v, ahora);
  }

  // ---- Etiquetas de precio (píldora con flecha). Todas se dibujan aquí para que sigan a su columna con la perspectiva.
  const FAMILIA = '"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif';
  const ORO = '#f6c453';
  const crece = (t) => (t >= 1 ? 1 : 0.55 + 0.45 * (1 - (1 - t) ** 3) + 0.12 * Math.sin(t * Math.PI)); // con un pequeño sobrepaso

  // Píldora con la punta de la flecha en (x, yPunta). "pequeno" añade una línea de texto pequeña encima del precio.
  function pildora(x, yPunta, { texto, pequeno = null, color = ROJO_AIRBNB, fuente = 14, s = 1, alfa = 1, dato = null }) {
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.font = `800 ${fuente}px ${FAMILIA}`;
    let w = ctx.measureText(texto).width + fuente * 1.85;
    const fp = 10;
    if (pequeno) {
      ctx.font = `800 ${fp}px ${FAMILIA}`;
      w = Math.max(w, ctx.measureText(pequeno).width + 26);
    }
    const h = pequeno ? fuente + fp + 14 : fuente + 12;
    const flecha = 6;
    // Las etiquetas de la calculadora se pueden pulsar: se guarda su rectángulo en pantalla.
    if (dato != null && alfa > 0.5) golpes.push({ x0: x - (w / 2) * s, x1: x + (w / 2) * s, y0: yPunta - (flecha + h) * s, y1: yPunta, dato });
    ctx.translate(x, yPunta); // se escala desde la punta de la flecha
    ctx.scale(s, s);
    ctx.translate(0, -(flecha + h / 2));
    ctx.globalAlpha = alfa;
    ctx.shadowColor = `${color}99`;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(h / 2, 16));
    ctx.moveTo(-5, h / 2 - 0.5);
    ctx.lineTo(0, h / 2 + flecha);
    ctx.lineTo(5, h / 2 - 0.5);
    ctx.fillStyle = 'rgba(7, 11, 20, 0.94)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = color;
    ctx.stroke();
    if (pequeno) {
      ctx.font = `800 ${fp}px ${FAMILIA}`;
      ctx.fillStyle = color;
      ctx.fillText(pequeno, 0, -h / 2 + fp / 2 + 7);
      ctx.font = `800 ${fuente}px ${FAMILIA}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(texto, 0, h / 2 - fuente / 2 - 6);
    } else {
      ctx.font = `800 ${fuente}px ${FAMILIA}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(texto, 0, 1);
    }
    ctx.restore();
  }

  // Precio del anuncio seleccionado, justo encima de su logo.
  function dibujarPrecio(a, x, yLogo, v, ahora) {
    const t = reducir ? 1 : Math.min(1, (ahora - t0Sel) / 420);
    pildora(x, yLogo - 5, { texto: eur(a.p), s: crece(t), alfa: Math.min(1, v * 1.6) * Math.min(1, t * 2.2) });
  }

  // ---- Calculadora: "PRECIO ESTIMADO" (el del modelo) y los comparables más cercanos, con su precio sobre la punta.
  let etiq = null; // { tuyo: {mlon, mlat, p}, comps: [anuncios], t0 }
  let golpes = []; // rectángulos pulsables de las etiquetas dibujadas en el último fotograma
  /** Qué etiqueta de la calculadora hay bajo el punto: 'tuyo', un anuncio, o null. */
  function golpe(pt) {
    for (let k = golpes.length - 1; k >= 0; k--) {
      const g = golpes[k];
      if (pt.x >= g.x0 - 3 && pt.x <= g.x1 + 3 && pt.y >= g.y0 - 3 && pt.y <= g.y1 + 3) return g.dato;
    }
    return null;
  }
  function etiquetasCalc(e) {
    etiq = e ? { ...e, t0: performance.now() } : null;
    map.triggerRepaint();
  }
  // Píxeles por metro en el centro de la pantalla (referencia de la perspectiva).
  const refPx = (z) => (512 * 2 ** z) / (M_POR_GRADO * Math.cos((map.getCenter().lat * Math.PI) / 180));
  function dibujarEtiquetasCalc(ahora, z) {
    golpes = [];
    if (!etiq) return false;
    let animando = false;
    if (z >= 14.6) {
      const ref = refPx(z);
      etiq.comps.forEach((a, k) => {
        if (a.i === selId) return; // el seleccionado ya lleva su propia etiqueta
        const t = reducir ? 1 : (ahora - etiq.t0 - 300 - k * 90) / 380;
        if (t < 1) animando = true;
        if (t <= 0) return;
        const alt = alturaColumna(a, tejado(a.i), factor(a));
        const p = punto(a, 0, 0, alt);
        if (p.x < -40 || p.x > ancho + 40 || p.y < -40 || p.y > alto + 40) return;
        const q = punto(a, 3, 0, alt);
        const esc = Math.max(0.55, Math.min(1.3, Math.hypot(q.x - p.x, q.y - p.y) / 3 / ref));
        const yLogo = z >= ZOOM_APARECE ? p.y - SOBRE_PUNTA * esc - (sprite.lado * esc) / 2 : p.y; // por encima del logo
        pildora(p.x, yLogo - 3, { texto: eur(a.p), fuente: 12, s: crece(Math.min(1, t)), alfa: Math.min(1, t * 2.2), dato: a });
      });
    }
    const u = etiq.tuyo;
    if (u) {
      const t = reducir ? 1 : (ahora - etiq.t0 - 150) / 420;
      if (t < 1) animando = true;
      if (t > 0) {
        const tt = Math.min(1, t);
        const p = punto(u, 0, 0, 0); // el centro del distrito (asunción del modelo), a ras de suelo
        const yPunta = p.y - 46;
        ctx.save();
        ctx.globalAlpha = Math.min(1, tt * 2.2);
        const g = ctx.createLinearGradient(0, yPunta, 0, p.y);
        g.addColorStop(0, ORO);
        g.addColorStop(1, 'rgba(246, 196, 83, 0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(p.x, yPunta);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.fillStyle = ORO;
        ctx.shadowColor = ORO;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        pildora(p.x, yPunta, { texto: eur(u.p), pequeno: 'PRECIO ESTIMADO', color: ORO, fuente: 17, s: crece(tt), alfa: Math.min(1, tt * 2.2), dato: 'tuyo' });
      }
    }
    return animando;
  }

  function dibujar() {
    const ahora = performance.now();
    const dt = Math.min(64, ahora - ultimo);
    ultimo = ahora;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, ancho, alto);
    const z = map.getZoom();

    // Anima cada valor hacia su objetivo (independiente de los fotogramas por segundo).
    let animando = selId != null && !reducir;
    for (const [id, e] of estados) {
      e.v = reducir ? e.objetivo : e.v + (e.objetivo - e.v) * (1 - Math.exp(-dt / 90));
      if (Math.abs(e.objetivo - e.v) < 0.004) e.v = e.objetivo;
      if (e.objetivo === 0 && e.v === 0) estados.delete(id);
      else if (e.v !== e.objetivo) animando = true;
    }

    if (z >= ZOOM_APARECE) {
      ctx.globalAlpha = Math.min(1, (z - ZOOM_APARECE) / (ZOOM_PLENO - ZOOM_APARECE));
      const b = map.getBounds();
      // Margen: la punta puede estar muy por encima de su base, así que se amplía el área hacia el norte.
      const o = b.getWest() - 0.002, e = b.getEast() + 0.002, su = b.getSouth() - 0.002, no = b.getNorth() + 0.004;
      // Píxeles por metro en el centro de la pantalla: referencia para saber cuánto se aleja cada columna.
      const ref = (512 * 2 ** z) / (M_POR_GRADO * Math.cos((map.getCenter().lat * Math.PI) / 180));
      const cand = [];
      for (const a of lista()) {
        if (estados.has(a.i)) continue; // los animados se dibujan aparte, encima
        if (a.mlon < o || a.mlon > e || a.mlat < su || a.mlat > no) continue;
        const f = factor(a);
        if (f < 0.05) continue;
        const alt = alturaColumna(a, tejado(a.i), f);
        const p = punto(a, 0, 0, alt); // 3D: la punta, no la base
        if (p.x < -20 || p.x > ancho + 20 || p.y < -20 || p.y > alto + 20) continue;
        const q = punto(a, 3, 0, alt); // 3 m al este: da la escala local (perspectiva)
        const esc = Math.max(0.55, Math.min(1.3, Math.hypot(q.x - p.x, q.y - p.y) / 3 / ref));
        const peso = f * Math.min(1, (esc - 0.5) / 0.35); // lejanos: más pequeños y transparentes
        if (peso < 0.04) continue;
        cand.push({ p, esc, peso });
      }
      cand.sort((u, w) => u.p.y - w.p.y); // los lejanos primero: los cercanos quedan encima
      const alfaZoom = ctx.globalAlpha;
      for (const c of cand) {
        const lado = sprite.lado * c.esc;
        ctx.globalAlpha = alfaZoom * c.peso;
        ctx.drawImage(sprite.c, c.p.x - lado / 2, c.p.y - SOBRE_PUNTA * c.esc - lado / 2, lado, lado);
      }
      ctx.globalAlpha = 1;
    }

    if (z >= ZOOM_EFECTOS && estados.size) {
      for (const e of estados.values()) {
        const sel = e.a.i === selId;
        dibujarFunda(e.a, e.v, sel ? '#ff7b80' : '#ffffff', ahora);
        if (sel) dibujarOndas(e.a, ahora);
      }
      for (const e of estados.values()) dibujarLogo(e.a, e.v, ahora);
    }

    if (dibujarEtiquetasCalc(ahora, z)) animando = true;
    if (animando) map.triggerRepaint(); // mientras hay animación, un fotograma tras otro
  }

  map.on('render', dibujar);
  return { dibujar, hover, seleccion, etiquetasCalc, golpe, ola: (g) => (olaG = g) };
}
