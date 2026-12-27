// Calculadora "¿Cuánto vale mi vivienda?": busca el precio que predice el modelo
// en la tabla precalculada predicciones.json y lo compara con anuncios reales.
import {
  nombreDistrito, nombreTipo, eur, decimal1, mediana, colorPrecio, reducirMovimiento, escapar,
} from './util.js';

// ---------- Modelo: índice en la lista plana ----------
// "precios" sigue el orden de itertools.product sobre los ejes de "orden":
// el ÚLTIMO eje varía más rápido. Índice = suma(posición_eje × stride_eje).
export function crearModelo(pred) {
  const ejes = pred.orden.map((nombre) => pred.ejes[nombre]);
  const strides = new Array(ejes.length);
  let s = 1;
  for (let k = ejes.length - 1; k >= 0; k--) {
    strides[k] = s;
    s *= ejes[k].length;
  }
  if (s !== pred.precios.length) {
    throw new Error(`predicciones.json incoherente: ${s} combinaciones y ${pred.precios.length} precios`);
  }

  const posicion = (k, valor) =>
    ejes[k].findIndex((v) => (typeof v === 'number' ? Math.abs(v - valor) < 1e-9 : v === valor));

  return {
    ejes: pred.ejes,
    orden: pred.orden,
    mae: pred.mae,
    indice(entrada) {
      let i = 0;
      pred.orden.forEach((nombre, k) => {
        const pos = posicion(k, entrada[nombre]);
        if (pos < 0) throw new Error(`Valor fuera del modelo: ${nombre} = ${entrada[nombre]}`);
        i += pos * strides[k];
      });
      return i;
    },
    predecir(entrada) {
      return pred.precios[this.indice(entrada)];
    },
  };
}

// ---------- Comparables reales ----------
export function buscarComparables(alojs, e) {
  const base = alojs.filter((a) => a.d === e.distrito && a.t === e.tipo_alojamiento);
  const exactos = base.filter((a) => a.cap === e.capacidad && a.dorm === e.dormitorios);
  if (exactos.length >= 8) {
    return { lista: exactos, criterio: `misma capacidad (${e.capacidad}) y dormitorios (${e.dormitorios})` };
  }
  const cercanos = base.filter(
    (a) => Math.abs(a.cap - e.capacidad) <= 1 && a.dorm != null && Math.abs(a.dorm - e.dormitorios) <= 1
  );
  if (cercanos.length >= 8) {
    return { lista: cercanos, criterio: `capacidad ${e.capacidad} ± 1 y dormitorios ${e.dormitorios} ± 1` };
  }
  return { lista: base, criterio: 'mismo distrito y tipo (hay pocos más parecidos)' };
}

// ---------- Interfaz ----------
const ICONO_AVISO =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l10 18H2z M12 10v5 M12 18v.5"/></svg>';

export function iniciarCalculadora({ modelo, alojs, alCalcular, alLimpiar }) {
  const form = document.getElementById('calc');
  const selDistrito = document.getElementById('c-distrito');
  const contTipo = document.getElementById('c-tipo');
  const contPunt = document.getElementById('c-puntuacion');
  const sw = document.getElementById('c-superhost');
  const avisos = document.getElementById('c-avisos');
  const resultado = document.getElementById('resultado');
  const elPrecio = document.getElementById('r-precio');

  // Opciones a partir de los ejes reales del modelo.
  selDistrito.innerHTML = modelo.ejes.distrito
    .map((d) => `<option value="${escapar(d)}"${d === 'Centro' ? ' selected' : ''}>${escapar(nombreDistrito(d))}</option>`)
    .join('');

  const subtTipo = { 'Entire home/apt': 'completa', 'Private room': 'privada', 'Shared room': 'compartida' };
  const cortoTipo = { 'Entire home/apt': 'Vivienda', 'Private room': 'Habitación', 'Shared room': 'Habitación' };
  contTipo.innerHTML = modelo.ejes.tipo_alojamiento
    .map(
      (t, k) => `<div class="opcion"><input type="radio" name="c-tipo" id="c-tipo-${k}" value="${escapar(t)}"${k === 0 ? ' checked' : ''}>
      <label for="c-tipo-${k}">${cortoTipo[t] || nombreTipo(t)}<small>${subtTipo[t] || ''}</small></label></div>`
    )
    .join('');

  const etPunt = { 4.3: 'Buena', 4.7: 'Muy buena', 4.9: 'Excelente' };
  contPunt.innerHTML = modelo.ejes.puntuacion
    .map(
      (p, k) => `<div class="opcion"><input type="radio" name="c-punt" id="c-punt-${k}" value="${p}"${k === 1 ? ' checked' : ''}>
      <label for="c-punt-${k}">★ ${decimal1(p)}<small>${etPunt[p] || ''}</small></label></div>`
    )
    .join('');

  // Steppers numéricos (personas, dormitorios, baños) con límites del modelo.
  const limites = {};
  for (const campo of ['capacidad', 'dormitorios', 'banos']) {
    const valores = modelo.ejes[campo];
    limites[campo] = [Math.min(...valores), Math.max(...valores)];
    const input = document.getElementById(`c-${campo}`);
    input.min = limites[campo][0];
    input.max = limites[campo][1];
  }

  const nombresCampo = { capacidad: 'personas', dormitorios: 'dormitorios', banos: 'baños' };

  function leerNumero(campo, ajustes) {
    const input = document.getElementById(`c-${campo}`);
    const [min, max] = limites[campo];
    let v = Number(String(input.value).replace(',', '.'));
    let original = input.value;
    if (!Number.isFinite(v) || input.value === '') v = min;
    let ajustado = Math.round(v);
    ajustado = Math.min(max, Math.max(min, ajustado));
    if (ajustado !== v) {
      ajustes.push(
        `El modelo cubre de ${min} a ${max} ${nombresCampo[campo]}: “${escapar(original || 'vacío')}” se ha ajustado a ${ajustado}.`
      );
      input.value = ajustado;
    }
    actualizarBotones(campo, ajustado);
    return ajustado;
  }

  function actualizarBotones(campo, v) {
    const paso = form.querySelector(`.paso[data-campo="${campo}"]`);
    const [min, max] = limites[campo];
    paso.querySelector('[data-delta="-1"]').disabled = v <= min;
    paso.querySelector('[data-delta="1"]').disabled = v >= max;
  }

  form.querySelectorAll('.paso').forEach((paso) => {
    const campo = paso.dataset.campo;
    const input = paso.querySelector('input');
    paso.querySelectorAll('button').forEach((b) =>
      b.addEventListener('click', () => {
        const [min, max] = limites[campo];
        const v = Math.min(max, Math.max(min, (Number(input.value) || min) + Number(b.dataset.delta)));
        input.value = v;
        cambio();
      })
    );
    input.addEventListener('change', () => cambio());
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); cambio(true); }
    });
  });

  sw.addEventListener('click', () => {
    const on = sw.getAttribute('aria-checked') !== 'true';
    sw.setAttribute('aria-checked', String(on));
    sw.querySelector('.interruptor-texto').textContent = on ? 'Sí' : 'No';
    cambio();
  });

  selDistrito.addEventListener('change', () => cambio(true));
  form.addEventListener('change', (ev) => {
    if (ev.target.type === 'radio') cambio();
  });
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    calcular(true);
  });

  let calculado = false;
  let precioMostrado = 0;
  let animacion = null;

  // Avisos de ajuste generados antes de calcular: se muestran ya y se conservan.
  let avisosPrevios = [];

  function cambio(volar = false) {
    if (calculado) calcular(volar);
    else {
      // Antes del primer cálculo, solo validamos (y avisamos si algo se ajusta).
      const { ajustes } = leerEntrada();
      avisosPrevios.push(...ajustes);
      mostrarAvisos(avisosPrevios);
    }
  }

  function leerEntrada() {
    const ajustes = [];
    const entrada = {
      distrito: selDistrito.value,
      tipo_alojamiento: form.querySelector('input[name="c-tipo"]:checked').value,
      capacidad: leerNumero('capacidad', ajustes),
      dormitorios: leerNumero('dormitorios', ajustes),
      banos: leerNumero('banos', ajustes),
      es_superhost: sw.getAttribute('aria-checked') === 'true' ? 1 : 0,
      puntuacion: Number(form.querySelector('input[name="c-punt"]:checked').value),
    };
    return { entrada, ajustes };
  }

  function mostrarAvisos(lista) {
    avisos.innerHTML = lista.map((t) => `<div class="aviso">${ICONO_AVISO}<span>${t}</span></div>`).join('');
  }

  function animarPrecio(destino) {
    cancelAnimationFrame(animacion);
    const origen = precioMostrado;
    if (reducirMovimiento() || origen === destino) {
      elPrecio.textContent = Math.round(destino);
      precioMostrado = destino;
      return;
    }
    const t0 = performance.now();
    const dur = 900;
    const paso = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - k, 4);
      const v = origen + (destino - origen) * e;
      elPrecio.textContent = Math.round(v);
      precioMostrado = v;
      if (k < 1) animacion = requestAnimationFrame(paso);
    };
    animacion = requestAnimationFrame(paso);
  }

  function pintarTira(lista, precio, med) {
    const tira = document.getElementById('r-tira');
    const precios = lista.map((a) => a.p);
    const maxP = Math.max(precio * 1.15, ...precios.slice().sort((a, b) => a - b).slice(0, Math.ceil(precios.length * 0.95)));
    const minP = 0;
    const x = (p) => `${Math.min(100, ((p - minP) / (maxP - minP)) * 100)}%`;
    const muestra = precios.length > 160 ? precios.filter((_, i) => i % Math.ceil(precios.length / 160) === 0) : precios;
    tira.innerHTML =
      '<div class="tira-eje"></div>' +
      muestra.map((p) => `<span class="tira-punto" style="left:${x(p)};background:${colorPrecio(p)}"></span>`).join('') +
      (med != null ? `<div class="tira-mediana" style="left:${x(med)}"><span>mediana ${eur(med)}</span></div>` : '') +
      `<div class="tira-tuyo" style="left:${x(precio)}"><span>${eur(precio)}</span></div>`;
    tira.setAttribute(
      'aria-label',
      `Distribución de ${lista.length} precios reales parecidos; mediana ${med != null ? eur(med) : 'sin datos'}; precio estimado ${eur(precio)}`
    );
  }

  function calcular(volar) {
    const { entrada, ajustes } = leerEntrada();
    const precio = modelo.predecir(entrada);
    const { lista, criterio } = buscarComparables(alojs, entrada);
    const med = mediana(lista.map((a) => a.p));
    const avisosLista = [...avisosPrevios, ...ajustes];
    avisosPrevios = [];

    if (entrada.dormitorios > entrada.capacidad) {
      avisosLista.push('Hay más dormitorios que personas: es una combinación poco habitual y el modelo la ha visto poco.');
    }
    if (lista.length < 5) {
      avisosLista.push(
        `Solo hay ${lista.length} anuncio${lista.length === 1 ? '' : 's'} real${lista.length === 1 ? '' : 'es'} de este tipo en ${escapar(nombreDistrito(entrada.distrito))}: toma la comparación con cautela.`
      );
    }
    mostrarAvisos(avisosLista);

    resultado.hidden = false;
    animarPrecio(precio);
    const mae = modelo.mae;
    document.getElementById('r-rango').textContent = `${eur(Math.max(0, precio - mae))} – ${eur(precio + mae)}`;
    document.getElementById('r-n').textContent = `${lista.length} anuncios`;

    const texto = document.getElementById('r-texto');
    if (lista.length && med != null) {
      const pct = Math.round((lista.filter((a) => a.p < precio).length / lista.length) * 100);
      const dif = precio - med;
      const rel = Math.abs(dif) < 5 ? 'prácticamente igual que' : dif > 0 ? `${eur(dif)} por encima de` : `${eur(-dif)} por debajo de`;
      texto.innerHTML = `El modelo estima <b>${eur(precio)}</b>, ${rel} la mediana real (<b>${eur(med)}</b>). Sería más caro que el <b>${pct} %</b> de los anuncios parecidos.`;
      pintarTira(lista, precio, med);
    } else {
      texto.textContent = 'No hay anuncios reales comparables en este distrito con este tipo.';
      document.getElementById('r-tira').innerHTML = '';
    }
    document.getElementById('r-criterio').textContent = `Comparables: ${nombreTipo(entrada.tipo_alojamiento).toLowerCase()} en ${nombreDistrito(entrada.distrito)}, ${criterio}.`;

    const primera = !calculado;
    calculado = true;
    alCalcular({ entrada, precio, comparables: lista, volar: volar || primera });
    if (primera || volar) {
      // Desplaza solo el panel (no la página) hasta el resultado.
      const sc = resultado.closest('.panel-scroll');
      const top = sc.scrollTop + resultado.getBoundingClientRect().top - sc.getBoundingClientRect().top - 8;
      sc.scrollTo({ top, behavior: reducirMovimiento() ? 'auto' : 'smooth' });
    }
  }

  function limpiar() {
    cancelAnimationFrame(animacion);
    alLimpiar();
    resultado.hidden = true;
    avisos.innerHTML = '';
    calculado = false;
    precioMostrado = 0;
  }
  document.getElementById('r-limpiar').addEventListener('click', limpiar);

  // Rellena la calculadora con un anuncio real (desde la ficha).
  return {
    limpiar,
    rellenarDesde(a) {
      if (modelo.ejes.distrito.includes(a.d)) selDistrito.value = a.d;
      const tipo = modelo.ejes.tipo_alojamiento.includes(a.t) ? a.t : 'Entire home/apt';
      form.querySelector(`input[name="c-tipo"][value="${CSS.escape(tipo)}"]`).checked = true;
      document.getElementById('c-capacidad').value = a.cap;
      document.getElementById('c-dormitorios').value = a.dorm ?? 1;
      document.getElementById('c-banos').value = Math.round(a.ban ?? 1) || 1;
      const on = a.sh === 1;
      sw.setAttribute('aria-checked', String(on));
      sw.querySelector('.interruptor-texto').textContent = on ? 'Sí' : 'No';
      if (a.rat != null) {
        const niveles = modelo.ejes.puntuacion;
        const cerca = niveles.reduce((m, v) => (Math.abs(v - a.rat) < Math.abs(m - a.rat) ? v : m), niveles[0]);
        form.querySelector(`input[name="c-punt"][value="${cerca}"]`).checked = true;
      }
      calcular(true);
    },
  };
}
