import { api } from '../api.js';
import { ICONOS } from '../iconos.js';
import { montarLayout } from '../layout.js';
import { tienePermiso } from '../sesion.js';
import {
  abrirModal,
  clp,
  conCarga,
  crudo,
  html,
  leerFormulario,
  mostrarErroresFormulario,
  render,
  toast,
  transcurrido,
} from '../ui.js';

/** RF-02: mapa de mesas. Abrir una mesa libre o entrar al pedido de una ocupada. */
const ctx = await montarLayout({ activo: 'mesas', permiso: 'mesas:ver' });

const ICONO_PERSONAS = crudo(
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/></svg>',
);

if (ctx) {
  const { usuario, contenido } = ctx;
  const puedeOperar = tienePermiso(usuario, 'pedidos:mesa');
  const puedeGestionar = tienePermiso(usuario, 'mesas:gestionar');
  let mesas = [];

  render(
    contenido,
    html`<div class="page-head">
        <div><h1 class="page-titulo">Mapa de mesas</h1><p class="page-sub" id="resumen">Cargando…</p></div>
        ${puedeGestionar ? html`<button class="btn btn-secundario" id="btn-gestionar">Gestionar mesas</button>` : ''}
      </div>
      <div class="leyenda" aria-label="Leyenda">
        <span><i class="punto punto-libre"></i>Disponible</span>
        <span><i class="punto punto-ocupada"></i>Ocupada</span>
        <span>Toca una mesa libre para abrirla, u ocupada para ver su pedido</span>
      </div>
      <div id="zonas" style="display:flex;flex-direction:column;gap:14px"></div>`,
  );

  const tarjeta = (m) => {
    const p = m.pedido;
    const responsable = p?.vinculadoCaja
      ? html`<span class="badge badge-caja">Caja</span> <span class="mesa-resp">${m.responsable?.nombre ?? ''}</span>`
      : html`<span class="mesa-resp">${m.responsable?.nombre ?? ''}</span>`;
    return html`<button class="mesa ${m.estado === 'Ocupada' ? 'ocupada' : ''}" data-mesa="${m.idMesa}"
        aria-label="Mesa ${m.idMesa}, ${m.estado}${m.responsable ? `, atendida por ${m.responsable.nombre}` : ''}">
      <div class="mesa-fila">
        <span class="mesa-num">Mesa ${m.idMesa}</span>
        <span class="mesa-cap">${ICONO_PERSONAS}${p?.cantidadComensales ? `${p.cantidadComensales}/` : ''}${m.capacidadPersonas}</span>
      </div>
      ${m.estado === 'Ocupada' && p
        ? html`<div>${responsable}</div>
          <div class="mesa-meta">Pedido #${p.numeroPedido} · hace ${transcurrido(p.fechaHoraApertura)}</div>
          <div class="mesa-fila">
            <span class="mesa-total">${clp(p.total)}</span>
            ${p.comandasPendientes ? html`<span class="badge badge-pend">${p.comandasPendientes} por entregar</span>` : ''}
          </div>`
        : html`<span class="badge badge-libre" style="align-self:flex-start">Disponible</span>`}
    </button>`;
  };

  async function cargar() {
    mesas = await api.get('/mesas');
    const ocupadas = mesas.filter((m) => m.estado === 'Ocupada').length;
    document.getElementById('resumen').textContent = `${mesas.length - ocupadas} disponibles · ${ocupadas} ocupadas`;
    const zonas = [...new Set(mesas.map((m) => m.ubicacion))];
    const cont = document.getElementById('zonas');
    if (!mesas.length) {
      render(cont, html`<div class="card vacio">No hay mesas registradas.${puedeGestionar ? ' Usa "Gestionar mesas" para crearlas.' : ''}</div>`);
      return;
    }
    render(
      cont,
      html`${zonas.map(
        (z) => html`<section><h2 class="zona-titulo">${z}</h2>
          <div class="grid-mesas" style="margin-top:12px">${mesas.filter((m) => m.ubicacion === z).map(tarjeta)}</div></section>`,
      )}`,
    );
    cont.querySelectorAll('[data-mesa]').forEach((b) =>
      b.addEventListener('click', () => alTocar(mesas.find((m) => m.idMesa === Number(b.dataset.mesa)))),
    );
  }

  function alTocar(mesa) {
    if (mesa.estado === 'Ocupada' && mesa.pedido) {
      location.href = `/pages/pedido.html?id=${mesa.pedido.idPedido}`;
      return;
    }
    if (!puedeOperar) return toast('Tu rol solo puede ver el mapa de mesas', 'error');
    const { el, cerrar } = abrirModal(
      `Abrir mesa ${mesa.idMesa}`,
      html`<form class="form" novalidate>
        <p class="muted" style="margin:0">${mesa.ubicacion} · capacidad ${mesa.capacidadPersonas} personas.
          ${usuario.rol !== 'Garzón' ? html`<br><strong>La mesa quedará vinculada a Caja.</strong>` : ''}</p>
        <div class="campo">
          <label for="m-com">Cantidad de comensales</label>
          <input class="input" id="m-com" name="cantidadComensales" type="number" min="1" max="${mesa.capacidadPersonas}" step="1" inputmode="numeric" value="${Math.min(2, mesa.capacidadPersonas)}">
        </div>
        <div class="alerta alerta-error oculto form-error" role="alert"></div>
        <div class="modal-acciones">
          <button type="button" class="btn btn-secundario" data-cancelar>Cancelar</button>
          <button type="submit" class="btn btn-primario">Abrir mesa</button>
        </div>
      </form>`,
    );
    const form = el.querySelector('form');
    form.querySelector('input').select();
    el.querySelector('[data-cancelar]').addEventListener('click', cerrar);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const pedido = await conCarga(form.querySelector('[type=submit]'), () =>
          api.post(`/mesas/${mesa.idMesa}/abrir`, { cantidadComensales: Number(leerFormulario(form).cantidadComensales) }),
        );
        location.href = `/pages/pedido.html?id=${pedido.idPedido}`;
      } catch (err) {
        mostrarErroresFormulario(form, err);
        if (err.status === 409) cargar();
      }
    });
  }

  function gestionarMesas() {
    const { el, cerrar } = abrirModal(
      'Gestionar mesas',
      html`<div class="tabla-wrap" style="max-height:45vh;overflow:auto">
          <table class="tabla" style="min-width:420px">
            <thead><tr><th>Mesa</th><th>Ubicación</th><th class="num">Capacidad</th><th></th></tr></thead>
            <tbody>${mesas.map(
              (m) => html`<tr data-fila="${m.idMesa}">
                <td><strong>${m.idMesa}</strong></td>
                <td><input class="input" name="ubicacion" value="${m.ubicacion}" maxlength="40" aria-label="Ubicación mesa ${m.idMesa}"></td>
                <td><input class="input" name="capacidadPersonas" type="number" min="1" max="50" value="${m.capacidadPersonas}" style="width:80px" aria-label="Capacidad mesa ${m.idMesa}"></td>
                <td><button class="btn btn-secundario btn-sm" data-guardar="${m.idMesa}">Guardar</button></td>
              </tr>`,
            )}</tbody>
          </table>
        </div>
        <form class="form card" id="form-nueva" novalidate style="margin-top:14px">
          <strong>Nueva mesa</strong>
          <div class="form-fila">
            <div class="campo"><label for="n-id">Número</label><input class="input" id="n-id" name="idMesa" type="number" min="1" max="999"></div>
            <div class="campo"><label for="n-ub">Ubicación</label><input class="input" id="n-ub" name="ubicacion" maxlength="40" placeholder="Salón principal"></div>
            <div class="campo"><label for="n-cap">Capacidad</label><input class="input" id="n-cap" name="capacidadPersonas" type="number" min="1" max="50"></div>
          </div>
          <div class="alerta alerta-error oculto form-error" role="alert"></div>
          <div><button class="btn btn-dorado" type="submit">${crudo(ICONOS.mas)} Agregar mesa</button></div>
        </form>
        <div class="modal-acciones"><button type="button" class="btn btn-primario" data-cerrar>Listo</button></div>`,
    );
    el.querySelector('[data-cerrar]').addEventListener('click', () => (cerrar(), cargar()));
    el.querySelectorAll('[data-guardar]').forEach((b) =>
      b.addEventListener('click', async () => {
        const fila = el.querySelector(`[data-fila="${b.dataset.guardar}"]`);
        try {
          await api.put(`/mesas/${b.dataset.guardar}`, {
            ubicacion: fila.querySelector('[name=ubicacion]').value,
            capacidadPersonas: Number(fila.querySelector('[name=capacidadPersonas]').value),
          });
          toast(`Mesa ${b.dataset.guardar} actualizada`);
        } catch (err) {
          toast(err.message, 'error');
        }
      }),
    );
    const form = el.querySelector('#form-nueva');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = leerFormulario(form);
      try {
        await api.post('/mesas', { idMesa: Number(d.idMesa), ubicacion: d.ubicacion, capacidadPersonas: Number(d.capacidadPersonas) });
        toast(`Mesa ${d.idMesa} creada`);
        cerrar();
        await cargar();
        gestionarMesas();
      } catch (err) {
        mostrarErroresFormulario(form, err);
      }
    });
  }

  document.getElementById('btn-gestionar')?.addEventListener('click', gestionarMesas);
  await cargar();
  setInterval(() => document.visibilityState === 'visible' && !document.querySelector('.modal-fondo') && cargar(), 5000);
}
