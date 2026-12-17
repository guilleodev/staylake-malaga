// Utilidades compartidas: colores, formatos y nombres legibles.

// Rampa de color por precio (€/noche), la misma que en la portada.
export const RAMPA = [
  [60, '#2563b0'],
  [100, '#2aa7d8'],
  [140, '#4fe3c1'],
  [190, '#f6d36a'],
  [280, '#ff8a5b'],
];

// Expresión de MapLibre que convierte un precio en color.
export function expresionRampa(entrada) {
  return ['interpolate', ['linear'], entrada, ...RAMPA.flat()];
}

function hexARgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const RAMPA_RGB = RAMPA.map(([p, c]) => [p, hexARgb(c)]);

// El mismo color, calculado en JS (para tarjetas, histograma, etc.).
export function colorPrecio(p) {
  if (p <= RAMPA_RGB[0][0]) return `rgb(${RAMPA_RGB[0][1].join(',')})`;
  for (let k = 1; k < RAMPA_RGB.length; k++) {
    const [p1, c1] = RAMPA_RGB[k];
    if (p <= p1) {
      const [p0, c0] = RAMPA_RGB[k - 1];
      const t = (p - p0) / (p1 - p0);
      const c = c0.map((v, j) => Math.round(v + (c1[j] - v) * t));
      return `rgb(${c.join(',')})`;
    }
  }
  return `rgb(${RAMPA_RGB[RAMPA_RGB.length - 1][1].join(',')})`;
}

// Nombres legibles en español.
export const TIPOS = {
  'Entire home/apt': 'Vivienda completa',
  'Private room': 'Habitación privada',
  'Shared room': 'Habitación compartida',
  'Hotel room': 'Habitación de hotel',
};
export const TIPOS_CORTOS = {
  'Entire home/apt': 'Vivienda',
  'Private room': 'Habitación',
  'Shared room': 'Compartida',
  'Hotel room': 'Hotel',
};
export const DISTRITOS = {
  'Bailen-Miraflores': 'Bailén-Miraflores',
  'Campanillas': 'Campanillas',
  'Carretera de Cadiz': 'Carretera de Cádiz',
  'Centro': 'Centro',
  'Churriana': 'Churriana',
  'Ciudad Jardin': 'Ciudad Jardín',
  'Cruz De Humilladero': 'Cruz de Humilladero',
  'Este': 'Este',
  'Palma-Palmilla': 'Palma-Palmilla',
  'Puerto de la Torre': 'Puerto de la Torre',
  'Teatinos-Universidad': 'Teatinos-Universidad',
};
export const nombreDistrito = (d) => DISTRITOS[d] || d;
export const nombreTipo = (t) => TIPOS[t] || t;

// Números en formato español (8.395, 49,50).
const fmtEntero = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' });
const fmtDec = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' });
const fmtUno = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const num = (n) => fmtEntero.format(n);
export const eur = (n) => `${fmtEntero.format(Math.round(n))} €`;
export const eurDec = (n) => `${fmtDec.format(n)} €`;
export const decimal1 = (n) => fmtUno.format(n);

export function mediana(valores) {
  if (!valores.length) return null;
  const s = Float64Array.from(valores).sort();
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export const reducirMovimiento = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const esMovil = () => window.matchMedia('(max-width: 820px)').matches;

export const escapar = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const ICONO_AIRBNB = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.001 18.275c-1.353-1.697-2.148-3.184-2.413-4.457-.263-1.027-.16-1.848.291-2.465.477-.71 1.188-1.056 2.121-1.056s1.643.345 2.12 1.063c.446.61.558 1.432.286 2.465-.291 1.298-1.085 2.785-2.412 4.458zm9.601 1.14c-.185 1.246-1.034 2.28-2.2 2.783-2.253.98-4.483-.583-6.392-2.704 3.157-3.951 3.74-7.028 2.385-9.018-.795-1.14-1.933-1.695-3.394-1.695-2.944 0-4.563 2.49-3.927 5.382.37 1.565 1.352 3.343 2.917 5.332-.98 1.085-1.91 1.856-2.732 2.333-.636.344-1.245.558-1.828.609-2.679.399-4.778-2.2-3.825-4.88.132-.345.395-.98.845-1.961l.025-.053c1.464-3.178 3.242-6.79 5.285-10.795l.053-.132.58-1.116c.45-.822.635-1.19 1.351-1.643.346-.21.77-.315 1.246-.315.954 0 1.698.558 2.016 1.007.158.239.345.557.582.953l.558 1.089.08.159c2.041 4.004 3.821 7.608 5.279 10.794l.026.025.533 1.22.318.764c.243.613.294 1.222.213 1.858zm1.22-2.39c-.186-.583-.505-1.271-.9-2.094v-.03c-1.889-4.006-3.642-7.608-5.307-10.844l-.111-.163C15.317 1.461 14.468 0 12.001 0c-2.44 0-3.476 1.695-4.535 3.898l-.081.16c-1.669 3.236-3.421 6.843-5.303 10.847v.053l-.559 1.22c-.21.504-.317.768-.345.847C-.172 20.74 2.611 24 5.98 24c.027 0 .132 0 .265-.027h.372c1.75-.213 3.554-1.325 5.384-3.317 1.829 1.989 3.635 3.104 5.382 3.317h.372c.133.027.239.027.265.027 3.37.003 6.152-3.261 4.802-6.975z"/></svg>';
