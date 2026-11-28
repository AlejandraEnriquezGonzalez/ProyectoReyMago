import { api } from '../api.js';
import { montarLayout } from '../layout.js';
import { confirmar, html, render, toast, transcurrido } from '../ui.js';

/**
 * RF-13 adaptado a comandas en papel: la sala ve las comandas en orden FIFO (más antiguas primero)
 * y las marca como entregadas al llevarlas a la mesa.
 */
const ctx = await montarLayout({ activo: 'comandas', permiso: 'comandas:entregar' });
const MINUTOS_ATRASO = 15;

if (ctx) {
  const filtro = { destino: '', estado: 'En Preparación' };

  render(
    ctx.contenido,
    html`<div class="page-head">
        <div><h1 class="page-titulo">Comandas</h1><p class="page-sub">En orden de llegada: la más antigua primero</p></div>
      </div>
      <div class="card filtros" style="align-items:center">
        <div class="tabs" role="group" aria-label="Área">
          ${[['', 'Todas'], ['Cocina', 'Cocina'], ['Barra', 'Barra']].map(
            ([v, t]) => html`<button class="tab" data-destino="${v}" aria-selected="${String(v === '')}">${t}</button>`,
          )}
        </div>
        <div class="tabs" role="group" aria-label="Estado" style="margin-left:auto">
          ${[['En Preparación', 'Por entregar'], ['Entregado', 'Entregadas']].map(
            ([v, t]) => html`<button class="tab" data-estado="${v}" aria-selected="${String(v === 'En Preparación')}">${t}</button>`,
          )}
        </div>
      </div>
      <div id="aviso-impresion"></div>
      <div class="grid-comandas" id="lista"></div>`,
  );

  const lista = document.getElementById('lista');
  const aviso = document.getElementById('aviso-impresion');

  /** Avisa si el agente de impresión no está imprimiendo (tickets atrasados o con error). */
  async function revisarImpresion() {
    const e = await api.get('/impresion/estado').catch(() => null);
    if (!e || !e.trabajos.length) return render(aviso, html``);
    render(
      aviso,
      html`<div class="alerta alerta-error" role="alert" style="display:flex;flex-direction:column;gap:8px">
        <strong>Problemas de impresión: ${e.conError} con error · ${e.atrasados} sin imprimir hace más de 1 minuto</strong>
        <span style="font-weight:600">Revisa que el PC del agente esté encendido y que las impresoras tengan papel y estén conectadas.</span>
        ${e.trabajos.map(
          (t) => html`<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-weight:600">
            <span class="badge ${t.destino === 'Cocina' ? 'badge-cocina' : 'badge-barra'}">${t.destino}</span>
            ${t.tipo} · ${t.idMesa ? `Mesa ${t.idMesa}` : 'Para llevar'} · #${t.numeroPedido}
            ${t.estado === 'Error' ? html`· ${t.ultimoError ?? 'Error'} <button class="btn btn-secundario btn-sm" data-reintentar="${t.idTrabajo}">Reintentar</button>` : html`· en espera`}
          </div>`,
        )}
      </div>`,
    );
    aviso.querySelectorAll('[data-reintentar]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await api.post(`/impresion/trabajos/${b.dataset.reintentar}/reintentar`);
          toast('Se volverá a imprimir');
          revisarImpresion();
        } catch (err) {
          toast(err.message, 'error');
        }
      }),
    );
  }

  async function cargar() {
    revisarImpresion();
    const params = new URLSearchParams(Object.entries(filtro).filter(([, v]) => v));
    const comandas = await api.get(`/comandas?${params}`);
    if (!comandas.length) {
      render(lista, html`<div class="card vacio" style="grid-column:1/-1">${filtro.estado === 'Entregado' ? 'No hay comandas entregadas en pedidos abiertos.' : 'No hay comandas por entregar.'}</div>`);
      return;
    }
    render(
      lista,
      html`${comandas.map((c) => {
        const minutos = (Date.now() - new Date(c.fechaHoraEnvio).getTime()) / 60000;
        const atrasada = c.estadoPreparacion === 'En Preparación' && minutos >= MINUTOS_ATRASO;
        const origen = c.pedido.idMesa ? `Mesa ${c.pedido.idMesa}` : 'Para llevar';
        return html`<article class="comanda ${atrasada ? 'atrasada' : ''} ${c.estadoPreparacion === 'Entregado' ? 'entregada' : ''}">
          <div class="mesa-fila">
            <span class="comanda-tit">${origen} · #${c.pedido.numeroPedido}</span>
            <span class="badge ${c.destino === 'Cocina' ? 'badge-cocina' : 'badge-barra'}">${c.destino}</span>
          </div>
          <div class="mesa-fila">
            <span class="mesa-meta">${c.pedido.vinculadoCaja ? 'Caja · ' : ''}${c.pedido.responsable}</span>
            <span class="tiempo ${atrasada ? 'atrasada' : ''}">hace ${transcurrido(c.fechaHoraEnvio)}</span>
          </div>
          <ul class="comanda-items">
            ${c.detalles.map((d) =>
              d.estado === 'Activo'
                ? html`<li><b>${d.cantidad}×</b> ${d.producto}</li>`
                : html`<li class="muted" style="text-decoration:line-through">${d.cantidad}× ${d.producto} (anulado)</li>`,
            )}
          </ul>
          ${c.observacion ? html`<div class="comanda-obs">${c.observacion}</div>` : ''}
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            ${c.estadoPreparacion === 'En Preparación' ? html`<button class="btn btn-dorado btn-sm" data-entregar="${c.idComanda}">Marcar entregado</button>` : ''}
            <button class="btn btn-secundario btn-sm" data-reimprimir="${c.idComanda}">Reimprimir</button>
            <a class="btn btn-secundario btn-sm" href="/pages/pedido.html?id=${c.pedido.idPedido}">Ver pedido</a>
          </div>
        </article>`;
      })}`,
    );
    lista.querySelectorAll('[data-entregar]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await api.patch(`/comandas/${b.dataset.entregar}/entregar`);
          toast('Comanda entregada');
          cargar();
        } catch (err) {
          toast(err.message, 'error');
          cargar();
        }
      }),
    );
    lista.querySelectorAll('[data-reimprimir]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!(await confirmar('Reimprimir comanda', 'Se imprimirá de nuevo marcada como REIMPRESIÓN.', 'Reimprimir'))) return;
        try {
          await api.post(`/comandas/${b.dataset.reimprimir}/reimprimir`);
          toast('Reimpresión enviada');
        } catch (err) {
          toast(err.message, 'error');
        }
      }),
    );
  }

  ctx.contenido.querySelectorAll('[data-destino]').forEach((b) =>
    b.addEventListener('click', () => {
      filtro.destino = b.dataset.destino;
      ctx.contenido.querySelectorAll('[data-destino]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      cargar();
    }),
  );
  ctx.contenido.querySelectorAll('[data-estado]').forEach((b) =>
    b.addEventListener('click', () => {
      filtro.estado = b.dataset.estado;
      ctx.contenido.querySelectorAll('[data-estado]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      cargar();
    }),
  );

  await cargar();
  setInterval(() => document.visibilityState === 'visible' && !document.querySelector('.modal-fondo') && cargar(), 5000);
}
