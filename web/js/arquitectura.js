// =========================================================
// StayLake Málaga · esquema de arquitectura en Databricks
// Cada nodo del SVG abre una ficha con lo que se hizo en esa
// pieza, sus cifras reales y las capturas del workspace.
// =========================================================
import { reducirMovimiento, escapar } from './util.js';

const RUTA = 'assets/capturas/';

// Contenido de cada ficha. Solo cifras comprobadas (docs/memoria.md y capturas).
const NODOS = {
  fuente: {
    producto: 'Origen de datos',
    titulo: 'Inside Airbnb',
    texto: 'Publicación de Málaga del 28/09/2026 (CC BY 4.0). Es lo único que viene de fuera: todo lo demás ocurre dentro de Databricks Free Edition.',
    cifras: [['9.505', 'alojamientos × 90 columnas'], ['3.469.487', 'filas de calendario (alojamiento y día)']],
  },
  volumen: {
    producto: 'Unity Catalog · Volume',
    titulo: 'Archivos originales',
    texto: 'Los CSV comprimidos se guardan tal cual en un volumen del esquema staylake.bronze. Desde ahí se puede volver a procesar todo sin descargar nada otra vez.',
  },
  bronze: {
    producto: 'Delta Lake · notebook 02_bronze',
    titulo: 'Bronze: tal como llegan',
    texto: 'Tablas Delta con los datos sin transformar, más el archivo de origen, la fecha de los datos y el momento de carga.',
    cifras: [['9.505', 'filas en listings'], ['3.469.487', 'filas en calendar']],
  },
  silver: {
    producto: 'Delta Lake · notebook 03_silver',
    titulo: 'Silver: datos fiables',
    texto: 'Tipos correctos, nombres en español y un indicador precio_verificado. Los alojamientos con precio dudoso se conservan: se descarta su precio, no el alojamiento.',
    cifras: [['8.478', 'alojamientos con precio verificado']],
  },
  gold: {
    producto: 'Delta Lake · notebook 04_gold',
    titulo: 'Gold: listo para usar',
    texto: 'Dos tablas: alojamientos (para el análisis y el modelo) y disponibilidad_mensual (12 meses completos). Se guardan recuentos de días y el porcentaje se calcula al final (SUM / SUM), así es correcto con cualquier filtro.',
    cifras: [['2', 'tablas Gold'], ['12', 'meses de disponibilidad']],
  },
  job: {
    producto: 'Lakeflow Jobs',
    titulo: 'Job staylake_medallion',
    texto: 'Encadena los notebooks bronze → silver → gold en cómputo serverless. Las tablas se sobrescriben, así que repetirlo no duplica filas. No tiene horario: los datos son una única publicación.',
    cifras: [['2 min 45 s', 'bronze'], ['19 s', 'silver'], ['16,3 s', 'gold']],
    capturas: [
      ['job_diagrama.png', 'Las tres tareas del Job, cada una en serverless'],
      ['job_ejecucion.png', 'Una ejecución completa en la línea de tiempo'],
    ],
  },
  dashboard: {
    producto: 'AI/BI Dashboard',
    titulo: 'Dashboard del mercado',
    texto: 'Construido sobre las tablas Gold, con filtros por tipo de alojamiento y distrito. Centro concentra unos 6.350 de los 9.505 alojamientos.',
    cifras: [['9.505', 'alojamientos'], ['150 €', 'precio mediano por noche'], ['4,65', 'puntuación media']],
    capturas: [
      ['dashboard_mercado.png', 'Vista general del dashboard'],
      ['dashboard_filtro_private_room.png', 'El mismo dashboard filtrado por habitación privada'],
    ],
  },
  genie: {
    producto: 'Genie',
    titulo: 'Preguntas en lenguaje natural',
    texto: 'Genie solo ve las tablas Gold, para que no use precios sin verificar. A «¿qué distrito tiene la mayor ocupación?» respondía con una «ocupación potencial»; tras reforzar sus instrucciones contesta que no hay datos de ocupación y ofrece la disponibilidad.',
    capturas: [
      ['genie_ocupacion_antes.png', 'Antes: confunde disponibilidad con ocupación'],
      ['genie_ocupacion_despues.png', 'Después: aclara que no hay datos de ocupación'],
      ['genie_mediana_distrito.png', 'Precio mediano por distrito'],
    ],
  },
  mlflow: {
    producto: 'MLflow · notebook 05_ml_precio',
    titulo: 'Dos modelos y una referencia',
    texto: 'Regresión lineal frente a Random Forest (scikit-learn), entrenados con 6.716 alojamientos y evaluados con 1.679 que no vieron. Cada ejecución queda registrada con sus parámetros y métricas.',
    cifras: [['49,50 €', 'error medio · Random Forest'], ['65,88 €', 'error medio · regresión lineal'], ['79,56 €', 'predecir siempre la mediana']],
    capturas: [
      ['mlflow_runs_tabla.png', 'Las dos ejecuciones con sus métricas'],
      ['mlflow_comparacion.png', 'Comparación de las ejecuciones en MLflow'],
    ],
  },
  registry: {
    producto: 'Unity Catalog · Models',
    titulo: 'staylake.ml.precio_alojamiento',
    texto: 'El Random Forest se registró como versión 1 con el alias @champion: quien lo usa pide «el campeón», no un número de versión.',
    cifras: [['11', 'características de entrada'], ['200', 'árboles'], ['0,648', 'R² en prueba']],
    capturas: [['modelo_registrado.png', 'El modelo registrado, con métricas, parámetros y firma']],
  },
  serving: {
    producto: 'Model Serving',
    titulo: 'Endpoint precio-alojamiento',
    texto: 'El modelo @champion publicado como API REST en CPU, con escalado a cero para gastar la mínima cuota. En la prueba, una vivienda entera en Centro para 4 personas, con 3 camas y una ubicación concreta → 171,74 € por noche. La calculadora puede dar otro precio porque asume las camas y usa el centro del distrito.',
    capturas: [
      ['endpoint_ready.png', 'El endpoint en estado Ready'],
      ['endpoint_respuesta.png', 'Una petición de prueba y su respuesta'],
    ],
  },
  web: {
    producto: 'Esta página',
    titulo: 'Mapa 3D y calculadora',
    texto: 'El modelo @champion calculó de antemano el precio de las 23.760 combinaciones de la calculadora. La web no llama al endpoint en vivo: funciona sin servidor y sin gastar cuota.',
    cifras: [['23.760', 'precios precalculados'], ['8.395', 'alojamientos en el mapa']],
  },
};

const svg = document.getElementById('arq-svg');
const detalle = document.getElementById('arq-detalle');
const nodos = [...svg.querySelectorAll('.nodo')];

// 1. Mostrar la ficha de un nodo y marcarlo como activo.
function mostrar(id) {
  const n = NODOS[id];
  nodos.forEach((g) => {
    const activo = g.dataset.nodo === id;
    g.classList.toggle('activo', activo);
    g.setAttribute('aria-pressed', String(activo));
    if (activo) g.classList.add('visto'); // deja de latir: ya lo has visto
  });
  const acento = svg.querySelector(`[data-nodo="${id}"]`).style.getPropertyValue('--acc');
  detalle.style.setProperty('--acc', acento);

  const cifras = (n.cifras || [])
    .map(([valor, etiqueta]) => `<div><b>${escapar(valor)}</b><span>${escapar(etiqueta)}</span></div>`)
    .join('');
  const capturas = (n.capturas || [])
    .map(([archivo, pie]) => `
      <button type="button" class="miniatura" data-src="${RUTA + archivo}" data-pie="${escapar(pie)}">
        <img src="${RUTA + archivo}" alt="${escapar(pie)}" loading="lazy">
        <span>${escapar(pie)}</span>
      </button>`)
    .join('');

  detalle.innerHTML = `
    <span class="mono arq-producto">${escapar(n.producto)}</span>
    <h3 class="arq-titulo">${escapar(n.titulo)}</h3>
    <p>${escapar(n.texto)}</p>
    ${cifras ? `<div class="arq-cifras">${cifras}</div>` : ''}
    ${capturas ? `<div class="arq-capturas">${capturas}</div>` : ''}`;
}

// 2. Cada nodo funciona como un botón: clic, Enter o espacio.
nodos.forEach((g, i) => {
  g.style.setProperty('--retardo', `${(-i * 0.7).toFixed(2)}s`); // cada destello sale en un punto distinto
  // Destello que recorre el marco: copia del rectángulo, solo trazo.
  const marco = g.querySelector('rect');
  const luz = marco.cloneNode();
  luz.setAttribute('class', 'borde-luz');
  luz.setAttribute('pathLength', '100');
  marco.after(luz);
  const n = NODOS[g.dataset.nodo];
  g.setAttribute('tabindex', '0');
  g.setAttribute('role', 'button');
  g.setAttribute('aria-label', `${n.producto}: ${n.titulo}`);
  // En pantallas estrechas la ficha queda debajo del esquema: se baja hasta ella para que se vea el cambio.
  const elegir = () => {
    mostrar(g.dataset.nodo);
    if (!matchMedia('(min-width: 900px)').matches) {
      detalle.scrollIntoView({ behavior: reducirMovimiento() ? 'auto' : 'smooth', block: 'nearest' });
    }
  };
  g.addEventListener('click', elegir);
  g.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); elegir(); }
  });
});

// 3. Partículas que recorren las aristas: el dato "fluye" por la plataforma.
if (!reducirMovimiento()) {
  const NS = 'http://www.w3.org/2000/svg';
  svg.querySelectorAll('.arista').forEach((camino, i) => {
    const duracion = Math.max(1.4, camino.getTotalLength() / 70); // misma velocidad en todas
    for (let k = 0; k < 2; k++) {
      const punto = document.createElementNS(NS, 'circle');
      punto.setAttribute('r', '2.2');
      punto.setAttribute('class', 'particula');
      const mov = document.createElementNS(NS, 'animateMotion');
      mov.setAttribute('dur', `${duracion}s`);
      mov.setAttribute('repeatCount', 'indefinite');
      mov.setAttribute('begin', `${-(k * duracion) / 2 - i * 0.3}s`);
      mov.setAttribute('path', camino.getAttribute('d'));
      punto.appendChild(mov);
      svg.insertBefore(punto, svg.querySelector('.nodo'));
    }
  });
}

// 4. Visor: la miniatura se abre a tamaño completo.
const visor = document.getElementById('visor');
const visorImg = document.getElementById('visor-img');
const visorPie = document.getElementById('visor-pie');

detalle.addEventListener('click', (e) => {
  const boton = e.target.closest('.miniatura');
  if (!boton) return;
  visorImg.src = boton.dataset.src;
  visorImg.alt = boton.dataset.pie;
  visorPie.textContent = boton.dataset.pie;
  visor.showModal();
});
// Se cierra con la X, haciendo clic fuera de la imagen o con Escape.
visor.addEventListener('click', (e) => {
  if (e.target === visor || e.target.closest('[data-cerrar-visor]')) visor.close();
});
// Escape cierra solo el visor, no también el panel «Cómo funciona».
visor.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });

// 5. Al abrir el panel se ve ya una pieza con capturas: el Job.
mostrar('job');
