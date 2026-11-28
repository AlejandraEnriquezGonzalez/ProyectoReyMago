import { api } from '../api.js';
import { montarLayout } from '../layout.js';
import { abrirModal, clp, conCarga, html, leerFormulario, refrescoAutomatico, render, toast } from '../ui.js';

/** RF-12: dashboards y reportes de ventas, mesas, garzones, productos e inventario. */
const ctx = await montarLayout({ activo: 'reportes', permiso: 'reportes:ver' });

const pct = (v) => (v === null || v === undefined ? '–' : `${String(v).replace('.', ',')}%`);
const minutos = (v) => (v === null || v === undefined ? '–' : v >= 60 ? `${Math.floor(v / 60)} h ${v % 60} min` : `${v} min`);
const fechaCorta = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-CL', { day: '2-digit', month: 'short' });
const fechaISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Rangos rápidos del filtro de período. */
function rangoRapido(clave) {
  const hoy = new Date();
  const d = (y, m, dd) => fechaISO(new Date(y, m, dd));
  const y = hoy.getFullYear();
  const m = hoy.getMonth();
  switch (clave) {
    case 'hoy': return [fechaISO(hoy), fechaISO(hoy)];
    case 'ayer': { const a = new Date(y, m, hoy.getDate() - 1); return [fechaISO(a), fechaISO(a)]; }
    case '7dias': return [d(y, m, hoy.getDate() - 6), fechaISO(hoy)];
    case 'semana': { const lunes = new Date(y, m, hoy.getDate() - ((hoy.getDay() + 6) % 7)); return [fechaISO(lunes), fechaISO(hoy)]; }
    case 'mes': return [d(y, m, 1), fechaISO(hoy)];
    case 'mesAnterior': return [d(y, m - 1, 1), d(y, m, 0)];
    default: return null;
  }
}

/** Tabla HTML a partir de la definición de columnas. */
function tabla(id, columnas, filas, { vacio = 'Sin datos en el período.' } = {}) {
  if (!filas.length) return html`<div class="vacio">${vacio}</div>`;
  return html`<div class="tabla-wrap"><table class="tabla" style="min-width:0" data-tabla="${id}">
    <thead><tr>${columnas.map(([t, , num]) => html`<th class="${num ? 'num' : ''}">${t}</th>`)}</tr></thead>
    <tbody>${filas.map((f) => html`<tr>${columnas.map(([, , num, fmt]) => html`<td class="${num ? 'num' : ''}">${fmt ? fmt(f) : ''}</td>`)}</tr>`)}</tbody>
  </table></div>`;
}

let graficos = [];
const C_SERIE = '#17294f'; // una sola serie: azul marino de la marca
const C_ANTERIOR = '#9ca3af'; // período anterior: gris, línea punteada
const C_GRILLA = '#ece7d8';
const C_TICK = '#6b7280';
const C_ETQ = '#374151';
// Paleta categórica validada (skill dataviz): el color sigue a la entidad, nunca al orden por monto.
const CATEGORICO = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];
const COLOR_PAGO = { Efectivo: CATEGORICO[0], 'Débito': CATEGORICO[1], 'Crédito': CATEGORICO[2] };
// Escala secuencial de un solo tono (claro → oscuro) para el mapa de calor.
const SECUENCIAL = ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#256abf', '#184f95', '#0d366b'];
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const DIAS_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const num = (v) => Number(v ?? 0).toLocaleString('es-CL');
/** Monto abreviado para los ejes ($1,5 M · $500 mil); los tooltips muestran el monto completo. */
const clpCorto = (v) =>
  Math.abs(v) >= 1e6 ? '$' + (v / 1e6).toLocaleString('es-CL', { maximumFractionDigits: 1 }) + ' M' : Math.abs(v) >= 1000 ? '$' + Math.round(v / 1000) + ' mil' : '$' + v;
const franja = (h) => `${String(h).padStart(2, '0')}:00–${String(h).padStart(2, '0')}:59`;

function crear(canvas, config) {
  if (!window.Chart || !canvas) return;
  graficos.push(new window.Chart(canvas, config));
}

/** Barras verticales u horizontales de una sola serie. */
function graficoBarras(canvas, etiquetas, valores, { horizontal = false, formato = clp, nombre = 'Ventas', max, extra } = {}) {
  crear(canvas, {
    type: 'bar',
    data: { labels: etiquetas, datasets: [{ label: nombre, data: valores, backgroundColor: C_SERIE, borderRadius: 4, maxBarThickness: 28 }] },
    options: {
      indexAxis: horizontal ? 'y' : 'x',
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (c) => [` ${nombre}: ${formato(c.raw)}`, ...(extra ? [` ${extra(c.dataIndex)}`] : [])] } },
      },
      scales: {
        [horizontal ? 'x' : 'y']: { beginAtZero: true, max, grid: { color: C_GRILLA }, ticks: { callback: (v) => (formato === clp ? clpCorto(v) : formato(v)), color: C_TICK, maxRotation: 0 } },
        [horizontal ? 'y' : 'x']: { grid: { display: false }, ticks: { color: C_ETQ } },
      },
    },
  });
}

/** Evolución de ventas: período actual (línea continua) y período anterior (gris punteado), alineados por posición. */
function graficoLineas(canvas, etiquetas, actual, anterior, { etiquetasAnt, nombre, nombreAnt }) {
  crear(canvas, {
    type: 'line',
    data: {
      labels: etiquetas,
      datasets: [
        { label: nombre, data: actual, borderColor: C_SERIE, backgroundColor: C_SERIE, borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, tension: 0.25 },
        { label: nombreAnt, data: anterior, borderColor: C_ANTERIOR, backgroundColor: C_ANTERIOR, borderWidth: 2, borderDash: [6, 4], pointRadius: 0, pointHoverRadius: 4, tension: 0.25 },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'bottom', labels: { color: C_ETQ, usePointStyle: true, pointStyle: 'line', boxWidth: 28 } },
        tooltip: {
          callbacks: {
            label: (c) =>
              c.datasetIndex === 0
                ? ` ${nombre}: ${clp(c.raw)}`
                : ` Anterior${etiquetasAnt[c.dataIndex] ? ` (${etiquetasAnt[c.dataIndex]})` : ''}: ${clp(c.raw)}`,
          },
        },
      },
      scales: {
        y: { beginAtZero: true, grid: { color: C_GRILLA }, ticks: { callback: (v) => clpCorto(v), color: C_TICK } },
        x: { grid: { display: false }, ticks: { color: C_ETQ, maxRotation: 0, autoSkip: true, autoSkipPadding: 12 } },
      },
    },
  });
}

/** Dona de participación: % de cada parte en la leyenda y el tooltip. */
function graficoDona(canvas, etiquetas, valores, colores) {
  const total = valores.reduce((a, b) => a + b, 0) || 1;
  const pctDe = (v) => `${(Math.round((v / total) * 1000) / 10).toString().replace('.', ',')}%`;
  crear(canvas, {
    type: 'doughnut',
    data: { labels: etiquetas, datasets: [{ data: valores, backgroundColor: colores, borderColor: '#ffffff', borderWidth: 2, hoverOffset: 6 }] },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      cutout: '62%',
      plugins: {
        legend: {
          position: window.innerWidth < 700 ? 'bottom' : 'right',
          labels: {
            color: C_ETQ,
            usePointStyle: true,
            pointStyle: 'circle',
            padding: 14,
            generateLabels: (chart) =>
              chart.data.labels.map((etq, i) => ({
                text: `${etq} · ${pctDe(valores[i])} · ${clp(valores[i])}`,
                fillStyle: colores[i],
                strokeStyle: colores[i],
                fontColor: C_ETQ,
                index: i,
                hidden: !chart.getDataVisibility(i),
              })),
          },
          onClick: (e, item, legend) => {
            legend.chart.toggleDataVisibility(item.index);
            legend.chart.update();
          },
        },
        tooltip: { callbacks: { label: (c) => ` ${c.label}: ${clp(c.raw)} (${pctDe(c.raw)})` } },
      },
    },
  });
}

/** Líneas de la mediana y nombres de los cuadrantes en la matriz de rentabilidad. */
const pluginCuadrantes = {
  id: 'cuadrantes',
  beforeDatasetsDraw(chart, _args, o) {
    const { ctx: g, chartArea: a, scales } = chart;
    const x = scales.x.getPixelForValue(o.mx);
    const y = scales.y.getPixelForValue(o.my);
    g.save();
    g.strokeStyle = C_ANTERIOR;
    g.setLineDash([5, 4]);
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, a.top);
    g.lineTo(x, a.bottom);
    g.moveTo(a.left, y);
    g.lineTo(a.right, y);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = C_TICK;
    g.font = '700 11px Manrope, sans-serif';
    const pad = 6;
    g.textBaseline = 'top';
    g.textAlign = 'right';
    g.fillText('Estrellas', a.right - pad, a.top + pad);
    g.textAlign = 'left';
    g.fillText('Rentables poco vendidos', a.left + pad, a.top + pad);
    g.textBaseline = 'bottom';
    g.textAlign = 'right';
    g.fillText('Populares de bajo margen', a.right - pad, a.bottom - pad);
    g.textAlign = 'left';
    g.fillText('A revisar', a.left + pad, a.bottom - pad);
    g.restore();
  },
};

/** Matriz de rentabilidad: unidades vendidas (X) contra margen % (Y). */
function graficoDispersion(canvas, puntos, mx, my) {
  crear(canvas, {
    type: 'scatter',
    data: { datasets: [{ label: 'Productos', data: puntos, backgroundColor: C_SERIE, borderColor: '#ffffff', borderWidth: 2, pointRadius: 6, pointHoverRadius: 8 }] },
    plugins: [pluginCuadrantes],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { display: false },
        cuadrantes: { mx, my },
        tooltip: {
          callbacks: {
            title: (items) => items[0].raw.nombre,
            label: (c) => [` ${num(c.raw.x)} unidades · margen ${pct(c.raw.y)}`, ` ${c.raw.cuadrante}`],
          },
        },
      },
      scales: {
        x: { beginAtZero: true, grace: '8%', title: { display: true, text: 'Unidades vendidas', color: C_TICK }, grid: { color: C_GRILLA }, ticks: { color: C_TICK } },
        y: { grace: '10%', title: { display: true, text: 'Margen bruto %', color: C_TICK }, grid: { color: C_GRILLA }, ticks: { color: C_TICK, callback: (v) => `${Math.round(v)}%` } },
      },
    },
  });
}

/** Mapa de calor día de la semana × hora (HTML: no depende de Chart.js y se imprime tal cual). */
function mapaCalor(celdas) {
  if (!celdas.length) return html`<div class="vacio">Sin datos en el período.</div>`;
  const horas = [...new Set(celdas.map((c) => c.hora))].sort((a, b) => a - b);
  const valor = new Map(celdas.map((c) => [`${c.dia}-${c.hora}`, c]));
  const max = Math.max(...celdas.map((c) => c.ventas)) || 1;
  const paso = (v) => Math.min(SECUENCIAL.length - 1, Math.floor((v / max) * SECUENCIAL.length));
  return html`<div class="calor-wrap"><table class="calor" aria-label="Ventas por día de la semana y hora">
      <thead><tr><th></th>${horas.map((h) => html`<th>${String(h).padStart(2, '0')}</th>`)}</tr></thead>
      <tbody>${DIAS_CORTOS.map(
        (d, i) => html`<tr><th class="dia">${d}</th>${horas.map((h) => {
          const c = valor.get(`${i}-${h}`);
          if (!c) return html`<td style="background:#f6f3ea" title="${DIAS[i]} ${franja(h)} · sin ventas"></td>`;
          const k = paso(c.ventas);
          return html`<td style="background:${SECUENCIAL[k]}" title="${DIAS[i]} ${franja(h)} · ${c.cantidad} ventas · ${clp(c.ventas)}"></td>`;
        })}</tr>`,
      )}</tbody></table></div>
    <div class="calor-escala"><span>Menos ventas</span>${SECUENCIAL.map((col) => html`<span class="paso" style="background:${col}"></span>`)}<span>Más ventas</span>
      <span style="margin-left:auto">Pasa el cursor sobre una celda para ver el detalle</span></div>`;
}

if (ctx) {
  if (window.Chart) {
    window.Chart.defaults.font.family = 'Manrope, sans-serif';
    window.Chart.defaults.font.size = 12;
  }
  const [d0, h0] = rangoRapido('mes');

  render(
    ctx.contenido,
    html`<div class="page-head">
        <div><h1 class="page-titulo">Reportes</h1><p class="page-sub" id="sub-periodo"></p></div>
        <div class="no-print" style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-dorado" id="btn-excel">Exportar Excel</button>
          <button class="btn btn-primario" id="btn-imprimir">Imprimir / PDF</button>
        </div>
      </div>
      <form class="card filtros no-print" id="filtros">
        <div class="campo"><label for="f-rango">Período</label>
          <select class="input" id="f-rango" name="rango">
            <option value="hoy">Hoy</option><option value="ayer">Ayer</option><option value="7dias">Últimos 7 días</option>
            <option value="semana">Esta semana</option><option value="mes" selected>Este mes</option><option value="mesAnterior">Mes anterior</option>
            <option value="personalizado">Personalizado</option>
          </select></div>
        <div class="campo"><label for="f-desde">Desde</label><input class="input" id="f-desde" name="desde" type="date" value="${d0}"></div>
        <div class="campo"><label for="f-hasta">Hasta</label><input class="input" id="f-hasta" name="hasta" type="date" value="${h0}"></div>
        <div class="campo"><label for="f-agr">Agrupar ventas por</label>
          <select class="input" id="f-agr" name="agrupacion"><option value="dia">Día</option><option value="semana">Semana</option><option value="mes">Mes</option></select></div>
      </form>
      <div class="no-print" style="display:flex;gap:12px;flex-wrap:wrap;align-items:center">
        <div class="buscador">
          <input class="input" id="buscar-tabla" type="search" placeholder="Buscar tabla o gráfico… (ej.: garzón, margen, mesas)" autocomplete="off"
            role="combobox" aria-expanded="false" aria-controls="lista-tablas" aria-label="Buscar tabla o gráfico">
          <div class="buscador-lista oculto" id="lista-tablas" role="listbox"></div>
        </div>
        <div class="tabs" role="tablist" id="tabs-cat"></div>
      </div>
      <div id="reporte" style="display:flex;flex-direction:column;gap:16px"></div>`,
  );

  const form = document.getElementById('filtros');
  const cont = document.getElementById('reporte');
  const catalogo = await api.get('/reportes/secciones');
  const categorias = [...new Set(catalogo.map((x) => x.categoria))];
  let categoriaActiva = categorias.includes(decodeURIComponent(location.hash.slice(1))) ? decodeURIComponent(location.hash.slice(1)) : categorias[0];

  // ---------- Pestañas por categoría ----------
  const tabsCat = document.getElementById('tabs-cat');
  render(tabsCat, html`${categorias.map((c) => html`<button class="tab" role="tab" data-cat="${c}" aria-selected="${String(c === categoriaActiva)}">${c}</button>`)}`);
  function activarCategoria(cat) {
    categoriaActiva = cat;
    history.replaceState(null, '', `#${encodeURIComponent(cat)}`);
    tabsCat.querySelectorAll('[data-cat]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.cat === cat)));
    cont.querySelectorAll('[data-panel]').forEach((pn) => pn.classList.toggle('oculto', pn.dataset.panel !== cat));
    graficos.forEach((g) => g.resize());
  }
  tabsCat.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => activarCategoria(b.dataset.cat)));

  // ---------- Buscador de tablas ----------
  const buscar = document.getElementById('buscar-tabla');
  const lista = document.getElementById('lista-tablas');
  const normalizar = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  let coincidencias = [];
  let marcado = 0;
  function irASeccion(sec) {
    activarCategoria(sec.categoria);
    lista.classList.add('oculto');
    buscar.setAttribute('aria-expanded', 'false');
    buscar.value = '';
    const el = document.getElementById(`sec-${sec.id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el.classList.add('resaltado');
    setTimeout(() => el.classList.remove('resaltado'), 1800);
  }
  function pintarLista() {
    const t = normalizar(buscar.value.trim());
    coincidencias = catalogo.filter((x) => !t || normalizar(`${x.titulo} ${x.categoria}`).includes(t));
    marcado = 0;
    render(
      lista,
      coincidencias.length
        ? html`${coincidencias.map((x, i) => html`<button type="button" class="buscador-item" role="option" data-i="${i}" aria-selected="${String(i === 0)}">${x.titulo}<span>${x.categoria}</span></button>`)}`
        : html`<div class="vacio" style="padding:12px">Sin coincidencias</div>`,
    );
    lista.classList.remove('oculto');
    buscar.setAttribute('aria-expanded', 'true');
    lista.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('mousedown', (e) => (e.preventDefault(), irASeccion(coincidencias[Number(b.dataset.i)]))));
  }
  buscar.addEventListener('input', pintarLista);
  buscar.addEventListener('focus', pintarLista);
  buscar.addEventListener('blur', () => setTimeout(() => lista.classList.add('oculto'), 150));
  buscar.addEventListener('keydown', (e) => {
    if (!coincidencias.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      marcado = (marcado + (e.key === 'ArrowDown' ? 1 : -1) + coincidencias.length) % coincidencias.length;
      lista.querySelectorAll('[data-i]').forEach((b) => b.setAttribute('aria-selected', String(Number(b.dataset.i) === marcado)));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      irASeccion(coincidencias[marcado]);
    } else if (e.key === 'Escape') {
      lista.classList.add('oculto');
    }
  });

  // ---------- Exportar Excel con selección de tablas ----------
  document.getElementById('btn-excel').addEventListener('click', () => {
    const { el, cerrar } = abrirModal(
      'Exportar a Excel',
      html`<form class="form" novalidate>
        <p class="muted" style="margin:0">Elige qué tablas incluir. Se descargará un archivo Excel con una hoja por cada tabla, para el período seleccionado.</p>
        <label class="check"><input type="checkbox" id="exp-todo"> <strong>Seleccionar todo</strong></label>
        ${categorias.map(
          (cat) => html`<fieldset class="export-grupo"><legend>${cat}</legend>
            ${catalogo.filter((x) => x.categoria === cat).map((x) => html`<label class="check"><input type="checkbox" name="secciones" value="${x.id}" ${x.categoria === categoriaActiva ? html`checked` : ''}> ${x.titulo}</label>`)}
          </fieldset>`,
        )}
        <div class="alerta alerta-error oculto form-error" role="alert"></div>
        <div class="modal-acciones"><button type="button" class="btn btn-secundario" data-cancelar>Cancelar</button><button class="btn btn-primario" type="submit">Descargar Excel</button></div>
      </form>`,
    );
    const f = el.querySelector('form');
    const casillas = [...f.querySelectorAll('[name=secciones]')];
    const todo = f.querySelector('#exp-todo');
    const sincronizarTodo = () => (todo.checked = casillas.every((c) => c.checked));
    todo.addEventListener('change', () => casillas.forEach((c) => (c.checked = todo.checked)));
    casillas.forEach((c) => c.addEventListener('change', sincronizarTodo));
    sincronizarTodo();
    el.querySelector('[data-cancelar]').addEventListener('click', cerrar);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const ids = casillas.filter((c) => c.checked).map((c) => c.value);
      const errorBox = f.querySelector('.form-error');
      if (!ids.length) {
        errorBox.textContent = 'Selecciona al menos una tabla.';
        errorBox.classList.remove('oculto');
        return;
      }
      const { desde, hasta, agrupacion } = leerFormulario(form);
      try {
        await conCarga(f.querySelector('[type=submit]'), async () => {
          const res = await fetch(`/api/reportes/excel?${new URLSearchParams({ desde, hasta, agrupacion, secciones: ids.join(',') })}`, { credentials: 'same-origin' });
          if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'No se pudo generar el Excel');
          const url = URL.createObjectURL(await res.blob());
          const a = Object.assign(document.createElement('a'), { href: url, download: `reporte-rey-mago_${desde}_${hasta}.xlsx` });
          document.body.append(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        });
        cerrar();
        toast(`Excel descargado (${ids.length} ${ids.length === 1 ? 'hoja' : 'hojas'})`);
      } catch (err) {
        errorBox.textContent = err.message;
        errorBox.classList.remove('oculto');
      }
    });
  });

  async function cargar() {
    const { desde, hasta, agrupacion } = leerFormulario(form);
    if (!desde || !hasta) return;
    let r;
    try {
      r = await api.get(`/reportes?${new URLSearchParams({ desde, hasta, agrupacion })}`);
    } catch (err) {
      toast(err.message, 'error');
      return;
    }
    pintar(r);
  }

  function pintar(r) {
    graficos.forEach((g) => g.destroy());
    graficos = [];
    const k = r.kpis;
    const p = r.periodo;
    const ant = r.anterior;
    const rangoTexto = (a, b) => (a === b ? fechaCorta(a) : `${fechaCorta(a)}–${fechaCorta(b)}`);
    document.getElementById('sub-periodo').textContent =
      p.desde === p.hasta ? `Día ${fechaCorta(p.desde)}` : `Del ${fechaCorta(p.desde)} al ${fechaCorta(p.hasta)} (${p.dias} días)`;

    /** ▲▼ y % de cambio respecto del período anterior. */
    const delta = (actual, previo, { neutro = false } = {}) => {
      const vs = 'vs. anterior';
      if (actual === null || actual === undefined || !previo) return html`<span class="kpi-delta neutro">sin datos previos · ${vs}</span>`;
      const cambio = Math.round(((actual - previo) / previo) * 1000) / 10;
      const clase = neutro || cambio === 0 ? 'neutro' : cambio > 0 ? 'sube' : 'baja';
      const flecha = cambio > 0 ? '▲' : cambio < 0 ? '▼' : '=';
      return html`<span class="kpi-delta ${clase}" title="Período anterior: ${rangoTexto(ant.periodo.desde, ant.periodo.hasta)}">${flecha} ${String(Math.abs(cambio)).replace('.', ',')}% ${vs}</span>`;
    };
    const kpi = (etq, valor, sub = '', destacado = false, variacion = '') =>
      html`<div class="kpi ${destacado ? 'destacado' : ''}"><span class="kpi-etq">${etq}</span><span class="kpi-valor">${valor}</span>${variacion}${sub}</div>`;
    const masVendidos = r.productos.filter((x) => x.unidades > 0).slice(0, 10);
    const menosVendidos = [...r.productos].sort((a, b) => a.unidades - b.unidades || a.ventas - b.ventas).slice(0, 10);
    const horario = r.mesas.horario;
    const horas = r.porHora.filter((x) => x.cantidad > 0);
    const etiquetaPeriodo = (x) => (p.agrupacion === 'mes' ? new Date(`${x.periodo}T12:00:00`).toLocaleDateString('es-CL', { month: 'short', year: 'numeric' }) : p.agrupacion === 'semana' ? `Sem. ${fechaCorta(x.periodo)}` : fechaCorta(x.periodo));
    const mesasOrden = [...r.mesas.mesas].sort((a, b) => b.ocupacionPct - a.ocupacionPct);
    const rent = r.rentabilidad;

    const colProductos = [
      ['Producto', (x) => x.producto, false, (x) => x.producto],
      ['Categoría', (x) => x.categoria, false, (x) => x.categoria],
      ['Unidades', (x) => x.unidades, true, (x) => x.unidades],
      ['Ventas', (x) => x.ventas, true, (x) => clp(x.ventas)],
      ['Costo', (x) => x.costo ?? '', true, (x) => (x.costo === null ? '–' : clp(x.costo))],
      ['Margen bruto', (x) => x.margen ?? '', true, (x) => (x.margen === null ? '–' : html`${clp(x.margen)} <span class="muted">(${pct(x.margenPct)})</span>`)],
    ];
    const colRentabilidad = [
      ['Producto', (x) => x.producto, false, (x) => x.producto],
      ['Categoría', (x) => x.categoria, false, (x) => x.categoria],
      ['Unidades', (x) => x.unidades, true, (x) => x.unidades],
      ['Margen %', (x) => x.margenPct, true, (x) => pct(x.margenPct)],
      ['Cuadrante', (x) => x.cuadrante, false, (x) => x.cuadrante],
    ];
    const colGarzones = [
      ['Responsable', (x) => x.responsable, false, (x) => (x.esCaja ? html`<span class="badge badge-caja">Caja</span>` : x.responsable)],
      ['Atenciones', (x) => x.atenciones, true, (x) => x.atenciones],
      ['Comensales', (x) => x.comensales, true, (x) => x.comensales],
      ['Ventas', (x) => x.ventas, true, (x) => clp(x.ventas)],
      ['Ticket promedio', (x) => x.ticketPromedio, true, (x) => clp(x.ticketPromedio)],
      ['Propinas', (x) => x.propinas, true, (x) => clp(x.propinas)],
      ['Propina %', (x) => x.propinaPct, true, (x) => pct(x.propinaPct)],
    ];
    const colMesas = [
      ['Mesa', (x) => x.idMesa, false, (x) => `Mesa ${x.idMesa}`],
      ['Ubicación', (x) => x.ubicacion, false, (x) => x.ubicacion],
      ['Atenciones', (x) => x.atenciones, true, (x) => x.atenciones],
      ['Rotación promedio (min)', (x) => x.rotacionMinutos ?? '', true, (x) => minutos(x.rotacionMinutos)],
      ['Ocupación %', (x) => x.ocupacionPct, true, (x) => pct(x.ocupacionPct)],
    ];
    const colSerie = [
      ['Período', (x) => x.periodo, false, etiquetaPeriodo],
      ['N° ventas', (x) => x.cantidad, true, (x) => x.cantidad],
      ['Ventas', (x) => x.ventas, true, (x) => clp(x.ventas)],
      ['Período anterior', (x) => x.ventasAnterior ?? '', true, (x) => (x.ventasAnterior === undefined ? '–' : clp(x.ventasAnterior))],
    ];
    const colHora = [
      ['Hora', (x) => `${x.hora}:00`, false, (x) => franja(x.hora)],
      ['N° ventas', (x) => x.cantidad, true, (x) => x.cantidad],
      ['Ventas', (x) => x.ventas, true, (x) => clp(x.ventas)],
    ];
    const colDiaHora = [
      ['Día', (x) => x.dia, false, (x) => DIAS[x.dia]],
      ['Franja', (x) => x.hora, false, (x) => franja(x.hora)],
      ['N° ventas', (x) => x.cantidad, true, (x) => x.cantidad],
      ['Ventas', (x) => x.ventas, true, (x) => clp(x.ventas)],
    ];
    const colPago = [
      ['Medio de pago', (x) => x.metodoPago, false, (x) => x.metodoPago],
      ['N° ventas', (x) => x.ventas, true, (x) => x.ventas],
      ['Monto pagado', (x) => x.monto, true, (x) => clp(x.monto)],
    ];
    const colCategoria = [
      ['Categoría', (x) => x.categoria, false, (x) => x.categoria],
      ['Unidades', (x) => x.unidades, true, (x) => x.unidades],
      ['Ventas', (x) => x.ventas, true, (x) => clp(x.ventas)],
    ];
    const colStockBajo = [
      ['Producto', (x) => x.producto, false, (x) => x.producto],
      ['Categoría', (x) => x.categoria, false, (x) => x.categoria],
      ['Disponible', (x) => x.disponible, true, (x) => html`<strong>${x.disponible}</strong>`],
      ['Stock mínimo', (x) => x.stockMinimo, true, (x) => x.stockMinimo],
    ];
    const colPorVencer = [
      ['Producto', (x) => x.producto, false, (x) => x.producto],
      ['Lote', (x) => x.idLote, true, (x) => x.idLote],
      ['Stock', (x) => x.stockActual, true, (x) => x.stockActual],
      ['Vence', (x) => x.fechaVencimiento, false, (x) => x.fechaVencimiento],
      ['Días para vencer', (x) => x.diasParaVencer, true, (x) => html`<span class="badge ${x.diasParaVencer <= 3 ? 'badge-pend' : 'badge-ocupada'}">${x.diasParaVencer} días</span>`],
    ];
    const titulo = (id) => catalogo.find((x) => x.id === id)?.titulo ?? id;
    const tarjeta = (id, cuerpo, nota = '') =>
      html`<section class="card" id="sec-${id}" data-seccion="${id}"><div class="card-tit"><h2>${titulo(id)}</h2></div>${cuerpo}
        ${nota ? html`<p class="muted" style="margin:8px 0 0;font-size:12px">${nota}</p>` : ''}</section>`;
    const lienzo = (canvas, etiqueta, alto = '') =>
      html`<div class="grafico" ${alto ? html`style="height:${alto}px"` : ''}><canvas id="${canvas}" role="img" aria-label="${etiqueta}"></canvas></div>`;
    const verTabla = (id, cols, filas) => html`<details class="ver-tabla"><summary>Ver tabla</summary>${tabla(id, cols, filas)}</details>`;
    const conGrafico = (id, canvas, cols, filas, { alto = '', nota = '' } = {}) =>
      tarjeta(id, html`${lienzo(canvas, titulo(id), alto)}${verTabla(id, cols, filas)}`, nota);
    const altoBarras = (n) => Math.max(180, n * 30 + 50);

    // La tabla de la serie incluye el período anterior alineado por posición.
    const serieConAnterior = r.serie.map((x, i) => ({ ...x, ventasAnterior: ant.serie[i]?.ventas }));

    const paneles = {
      Resumen: tarjeta('resumen', html`<div class="kpis">
          ${kpi('Ventas del período (con IVA)', clp(k.ventas), html`<span class="kpi-sub">detalle por día, semana o mes en Ventas</span>`, true, delta(k.ventas, ant.kpis.ventas))}
          ${kpi('Ticket promedio', clp(k.ticketPromedio), html`<span class="kpi-sub">general</span>`, false, delta(k.ticketPromedio, ant.kpis.ticketPromedio))}
          ${kpi('Ticket por persona', clp(k.ticketPorPersona), html`<span class="kpi-sub">${k.comensales} comensales en mesas</span>`, false, delta(k.ticketPorPersona, ant.kpis.ticketPorPersona))}
          ${kpi('Ocupación de mesas', pct(r.mesas.ocupacionPct), html`<span class="kpi-sub">horario ${horario.horaApertura}–${horario.horaCierre}</span>`, false, delta(r.mesas.ocupacionPct, ant.ocupacionPct))}
          ${kpi('Rotación de mesas', minutos(r.mesas.rotacionPromedioMinutos), html`<span class="kpi-sub">promedio por atención</span>`, false, delta(r.mesas.rotacionPromedioMinutos, ant.rotacionPromedioMinutos, { neutro: true }))}
          ${kpi('Alertas de inventario', r.alertas.stockBajo.length + r.alertas.porVencer.length, html`<span class="kpi-sub">${r.alertas.stockBajo.length} stock bajo · ${r.alertas.porVencer.length} por vencer</span>`)}
        </div>`, `La variación compara con el período anterior de igual duración (${rangoTexto(ant.periodo.desde, ant.periodo.hasta)}). El horario de atención se configura en Caja.`),
      Ventas: html`${conGrafico('ventas-periodo', 'g-serie', colSerie, serieConAnterior, { alto: 300 })}
        ${tarjeta('ventas-dia-hora', html`${mapaCalor(r.porDiaHora)}${verTabla('dia-hora', colDiaHora, r.porDiaHora)}`, 'Color más oscuro = más ventas. Muestra las horas pico de cada día de la semana en el período.')}
        ${conGrafico('ventas-hora', 'g-horas', colHora, horas)}
        <div class="grid-graficos">
          ${conGrafico('ventas-categoria', 'g-categorias', colCategoria, r.porCategoria)}
          ${conGrafico('ventas-medio-pago', 'g-pagos', colPago, r.porMedioPago)}
        </div>`,
      Productos: html`<div class="grid-graficos">
          ${conGrafico('productos-mas-vendidos', 'g-top', colProductos, masVendidos, { alto: altoBarras(masVendidos.length) })}
          ${tarjeta('productos-menos-vendidos', tabla('menos', colProductos, menosVendidos))}
        </div>
        ${conGrafico('productos-rentabilidad', 'g-rentabilidad', colRentabilidad, rent.productos, {
          alto: 380,
          nota: `Las líneas punteadas marcan la mediana (${num(rent.medianaUnidades)} unidades · margen ${pct(rent.medianaMargenPct)}). Estrellas: se venden mucho y dejan buen margen. Populares de bajo margen: revisar precio o costo. Rentables poco vendidos: conviene promoverlos. A revisar: candidatos a cambiar o sacar del menú. Solo incluye productos con costo registrado (con control de inventario).`,
        })}
        ${tarjeta('productos-margen', tabla('todos', colProductos, r.productos), 'Margen = venta neta (sin IVA) − costo de compra de los lotes descontados. Los productos sin control de inventario no tienen costo registrado.')}`,
      Garzones: tarjeta('garzones', html`<div class="graficos-par">
          <div><h3>Ventas (con IVA)</h3>${lienzo('g-garz-ventas', 'Ventas por responsable', altoBarras(r.garzones.length))}</div>
          <div><h3>Propinas</h3>${lienzo('g-garz-propinas', 'Propinas por responsable', altoBarras(r.garzones.length))}</div>
        </div>${tabla('garzones', colGarzones, r.garzones)}`, '"Caja" agrupa las mesas abiertas por Administrador, Jefe de Local o Cajero y los pedidos para llevar.'),
      Mesas: tarjeta('mesas', html`${lienzo('g-mesas', 'Ocupación por mesa', altoBarras(mesasOrden.length))}${tabla('mesas', colMesas, r.mesas.mesas)}`, `Ocupación total ${pct(r.mesas.ocupacionPct)} · rotación promedio ${minutos(r.mesas.rotacionPromedioMinutos)} · horario ${horario.horaApertura}–${horario.horaCierre} (se configura en Caja).`),
      Inventario: html`<div class="grid-graficos">
          ${tarjeta('alertas-stock-bajo', tabla('stock-bajo', colStockBajo, r.alertas.stockBajo, { vacio: 'Ningún producto bajo su stock mínimo.' }))}
          ${tarjeta('alertas-por-vencer', tabla('por-vencer', colPorVencer, r.alertas.porVencer, { vacio: 'Ningún lote vence en los próximos 10 días.' }))}
        </div>
        <p class="muted no-print" style="margin:0;font-size:12px">Las alertas muestran el estado actual del inventario (no dependen del período). Para gestionarlas, ve a <a href="/pages/inventario.html#alertas">Inventario → Alertas</a>.</p>`,
    };

    render(
      cont,
      html`<p class="solo-impresion muted" style="margin:0">Rey Mago · Reporte del ${fechaCorta(p.desde)} al ${fechaCorta(p.hasta)} · generado ${new Date().toLocaleString('es-CL')}</p>
        ${categorias.map(
          (cat) => html`<div class="panel-cat ${cat === categoriaActiva ? '' : 'oculto'}" data-panel="${cat}" role="tabpanel" aria-label="${cat}">
            <h2 class="solo-impresion titulo" style="margin:8px 0 0">${cat}</h2>${paneles[cat] ?? ''}</div>`,
        )}`,
    );

    const g = (id) => document.getElementById(id);
    graficoLineas(g('g-serie'), r.serie.map(etiquetaPeriodo), r.serie.map((x) => x.ventas), ant.serie.slice(0, r.serie.length).map((x) => x.ventas), {
      etiquetasAnt: ant.serie.map(etiquetaPeriodo),
      nombre: `Período actual (${rangoTexto(p.desde, p.hasta)})`,
      nombreAnt: `Período anterior (${rangoTexto(ant.periodo.desde, ant.periodo.hasta)})`,
    });
    graficoBarras(g('g-horas'), horas.map((x) => `${String(x.hora).padStart(2, '0')}:00`), horas.map((x) => x.ventas));
    const catOrden = [...new Set(r.productos.map((x) => x.categoria))].sort((a, b) => a.localeCompare(b, 'es'));
    graficoDona(g('g-categorias'), r.porCategoria.map((x) => x.categoria), r.porCategoria.map((x) => x.ventas),
      r.porCategoria.map((x) => CATEGORICO[catOrden.indexOf(x.categoria) % CATEGORICO.length]));
    graficoDona(g('g-pagos'), r.porMedioPago.map((x) => x.metodoPago), r.porMedioPago.map((x) => x.monto),
      r.porMedioPago.map((x) => COLOR_PAGO[x.metodoPago] ?? CATEGORICO[3]));
    graficoBarras(g('g-top'), masVendidos.map((x) => x.producto), masVendidos.map((x) => x.unidades), {
      horizontal: true, nombre: 'Unidades', formato: num, extra: (i) => `Ventas: ${clp(masVendidos[i].ventas)}`,
    });
    graficoDispersion(g('g-rentabilidad'), rent.productos.map((x) => ({ x: x.unidades, y: x.margenPct, nombre: x.producto, cuadrante: x.cuadrante })), rent.medianaUnidades, rent.medianaMargenPct);
    const responsables = r.garzones.map((x) => x.responsable);
    graficoBarras(g('g-garz-ventas'), responsables, r.garzones.map((x) => x.ventas), {
      horizontal: true, extra: (i) => `${r.garzones[i].atenciones} atenciones · ticket ${clp(r.garzones[i].ticketPromedio)}`,
    });
    graficoBarras(g('g-garz-propinas'), responsables, r.garzones.map((x) => x.propinas), {
      horizontal: true, nombre: 'Propinas', extra: (i) => `${pct(r.garzones[i].propinaPct)} de sus ventas`,
    });
    graficoBarras(g('g-mesas'), mesasOrden.map((x) => `Mesa ${x.idMesa}`), mesasOrden.map((x) => x.ocupacionPct), {
      horizontal: true, nombre: 'Ocupación', formato: pct, max: 100, extra: (i) => `${mesasOrden[i].atenciones} atenciones · ${mesasOrden[i].ubicacion}`,
    });
  }

  // Al imprimir se muestran todas las pestañas: los gráficos ocultos se redimensionan antes.
  let ocultosAntesDeImprimir = [];
  window.addEventListener('beforeprint', () => {
    ocultosAntesDeImprimir = [...cont.querySelectorAll('.panel-cat.oculto')];
    ocultosAntesDeImprimir.forEach((pn) => pn.classList.remove('oculto'));
    graficos.forEach((gr) => gr.resize());
  });
  window.addEventListener('afterprint', () => {
    ocultosAntesDeImprimir.forEach((pn) => pn.classList.add('oculto'));
    ocultosAntesDeImprimir = [];
    graficos.forEach((gr) => gr.resize());
  });

  form.addEventListener('change', (e) => {
    if (e.target.name === 'rango') {
      const r = rangoRapido(e.target.value);
      if (r) [form.desde.value, form.hasta.value] = r;
    } else if (e.target.name === 'desde' || e.target.name === 'hasta') {
      form.rango.value = 'personalizado';
    }
    cargar();
  });
  document.getElementById('btn-imprimir').addEventListener('click', () => window.print());
  await cargar();
  // Cada 30 s vuelve a consultar el período elegido
  refrescoAutomatico(cargar, 30000);
}
