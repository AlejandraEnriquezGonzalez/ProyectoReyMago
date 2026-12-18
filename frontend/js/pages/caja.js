import { api } from '../api.js';
import { montarLayout, pintarEstadoCaja } from '../layout.js';
import { tienePermiso } from '../sesion.js';
import {
  abrirModal,
  clp,
  conCarga,
  hora,
  html,
  leerFormulario,
  mostrarErroresFormulario,
  conservarCampos,
  refrescoAutomatico,
  render,
  toast,
} from '../ui.js';

/** Turnos de caja: apertura, depósitos y pagos a proveedor, y cierre con arqueo por denominación. */
const ctx = await montarLayout({ activo: 'caja', permiso: 'caja:gestionar' });

const TURNOS = ['Mañana', 'Tarde', 'Noche'];
const DENOMINACIONES = [20000, 10000, 5000, 2000, 1000, 500, 100, 50, 10];
const fechaHora = (f) => (f ? new Date(f).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' }) : '–');
const signo = (n) => (n > 0 ? `+${clp(n)}` : n < 0 ? `−${clp(-n)}` : clp(0));

if (ctx) {
  const { usuario, contenido } = ctx;
  const esAdmin = tienePermiso(usuario, 'usuarios:gestionar');

  async function cargar() {
    const [actual, estado, historial] = await Promise.all([api.get('/caja/actual'), api.get('/caja/estado'), api.get('/caja/historial')]);
    render(
      contenido,
      html`<div class="page-head"><div><h1 class="page-titulo">Caja</h1><p class="page-sub">Turno, movimientos de efectivo y arqueo</p></div>
          ${esAdmin ? html`<button class="btn btn-secundario" id="btn-horario">Horario de atención</button>` : ''}</div>
        <div id="turno" style="display:flex;flex-direction:column;gap:14px"></div>
        <div id="ventas-turno"></div>
        <h2 class="titulo" style="margin:8px 0 0;font-size:18px">Historial de turnos</h2>
        <div class="card" style="padding:6px"><div class="tabla-wrap" id="historial"></div></div>`,
    );
    if (actual) {
      pintarAbierta(actual);
      pintarVentas(await api.get(`/ventas/caja/${actual.idCaja}`));
    }
    else pintarCerrada(estado.turnoSugerido);
    pintarHistorial(historial);
    pintarEstadoCaja(usuario);
    document.getElementById('btn-horario')?.addEventListener('click', editarHorario);
  }

  // ---------- Horario de atención (solo Administrador) ----------
  async function editarHorario() {
    const h = await api.get('/configuracion/horario');
    const { el, cerrar } = abrirModal(
      'Horario de atención',
      html`<form class="form" novalidate>
        <p class="muted" style="margin:0">Horario en que el local atiende. Se usa para calcular la ocupación de mesas en Reportes.</p>
        <div class="form-fila">
          <div class="campo"><label for="h-ap">Apertura</label><input class="input" id="h-ap" name="horaApertura" type="time" value="${h.horaApertura}"></div>
          <div class="campo"><label for="h-ci">Cierre</label><input class="input" id="h-ci" name="horaCierre" type="time" value="${h.horaCierre}"></div>
        </div>
        <div class="alerta alerta-error oculto form-error" role="alert"></div>
        <div class="modal-acciones"><button type="button" class="btn btn-secundario" data-cancelar>Cancelar</button><button class="btn btn-primario" type="submit">Guardar</button></div>
      </form>`,
    );
    const f = el.querySelector('form');
    el.querySelector('[data-cancelar]').addEventListener('click', cerrar);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await conCarga(f.querySelector('[type=submit]'), () => api.put('/configuracion/horario', leerFormulario(f)));
        window.dispatchEvent(new Event('caja:cambio'));
        cerrar();
        toast(`Horario actualizado: ${f.horaApertura.value}–${f.horaCierre.value}`);
      } catch (err) {
        mostrarErroresFormulario(f, err);
      }
    });
  }

  // ---------- Sin caja abierta ----------
  function pintarCerrada(sugerido) {
    const cont = document.getElementById('turno');
    render(
      cont,
      html`<div class="alerta alerta-error" role="status">No hay caja abierta. Mientras esté cerrada no se pueden registrar cobros.</div>
        <form class="card form" id="form-abrir" style="max-width:560px" novalidate>
          <h2 class="titulo" style="margin:0;font-size:18px">Abrir caja</h2>
          <div class="form-fila">
            <div class="campo"><label for="turno-sel">Turno</label>
              <select class="input" id="turno-sel" name="turno">${TURNOS.map((t) => html`<option ${t === sugerido ? html`selected` : ''}>${t}</option>`)}</select></div>
            <div class="campo"><label for="saldo">Efectivo inicial ($)</label>
              <input class="input" id="saldo" name="saldoInicial" type="number" min="0" step="1" inputmode="numeric" placeholder="Ej.: 50000"></div>
          </div>
          <div class="alerta alerta-error oculto form-error" role="alert"></div>
          <div><button class="btn btn-primario" type="submit">Abrir caja</button></div>
        </form>`,
    );
    const form = document.getElementById('form-abrir');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = leerFormulario(form);
      try {
        await conCarga(form.querySelector('button'), () =>
          api.post('/caja/abrir', { turno: d.turno, saldoInicial: d.saldoInicial === '' ? undefined : Number(d.saldoInicial) }),
        );
        window.dispatchEvent(new Event('caja:cambio'));
        toast('Caja abierta');
        cargar();
      } catch (err) {
        mostrarErroresFormulario(form, err);
      }
    });
  }

  // ---------- Caja abierta ----------
  function pintarAbierta(c) {
    const t = c.totales;
    const kpi = (etq, valor, sub = '', destacado = false) =>
      html`<div class="kpi ${destacado ? 'destacado' : ''}"><span class="kpi-etq">${etq}</span><span class="kpi-valor">${valor}</span>${sub ? html`<span class="kpi-sub">${sub}</span>` : ''}</div>`;
    render(
      document.getElementById('turno'),
      html`<div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
          <div>
            <span class="badge badge-ok">Abierta</span>
            <strong style="margin-left:6px">Turno ${c.turno}</strong>
            <span class="muted"> · ${c.cajero.nombre} · desde ${fechaHora(c.fechaHora)}</span>
            ${c.cajero.idUsuario !== usuario.idUsuario ? html`<div class="muted" style="font-size:12px;margin-top:4px">Esta caja la abrió otro usuario. Puedes cerrarla si corresponde al cambio de turno.</div>` : ''}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-secundario" id="btn-mov">Registrar movimiento</button>
            <button class="btn btn-primario" id="btn-cerrar">Cerrar caja</button>
          </div>
        </div>
        <div class="kpis">
          ${kpi('Efectivo inicial', clp(c.saldoInicial))}
          ${kpi('Ventas en efectivo', clp(t.ventasEfectivo))}
          ${kpi('Débito', clp(t.ventasDebito))}
          ${kpi('Crédito', clp(t.ventasCredito))}
          ${kpi('Total cobrado', clp(t.totalCobrado), `${t.cantidadVentas} ventas · propinas ${clp(t.propinas)}`)}
          ${kpi('Depósitos al banco', t.depositos ? `−${clp(t.depositos)}` : clp(0))}
          ${kpi('Pagos a proveedor', t.pagosProveedor ? `−${clp(t.pagosProveedor)}` : clp(0))}
          ${kpi('Efectivo esperado en caja', clp(t.efectivoEsperado), 'inicial + efectivo − depósitos − proveedores', true)}
        </div>
        <div class="card" style="padding:6px">
          ${c.movimientos.length
            ? html`<div class="tabla-wrap"><table class="tabla" style="min-width:480px">
                <thead><tr><th>Hora</th><th>Tipo</th><th>Motivo</th><th class="num">Monto</th></tr></thead>
                <tbody>${c.movimientos.map(
                  (m) => html`<tr><td>${hora(m.fechaHora)}</td><td>${m.tipo === 'Deposito' ? 'Depósito al banco' : 'Pago a proveedor'}</td>
                    <td>${m.motivo ?? ''}</td><td class="num">−${clp(m.monto)}</td></tr>`,
                )}</tbody></table></div>`
            : html`<div class="vacio">Sin depósitos ni pagos a proveedor en este turno.</div>`}
        </div>`,
    );
    document.getElementById('btn-mov').addEventListener('click', () => registrarMovimiento(c));
    document.getElementById('btn-cerrar').addEventListener('click', () => cerrarCaja(c));
  }

  function registrarMovimiento(c) {
    const { el, cerrar } = abrirModal(
      'Registrar movimiento de efectivo',
      html`<form class="form" novalidate>
        <div class="form-fila">
          <div class="campo"><label for="mv-tipo">Tipo</label>
            <select class="input" id="mv-tipo" name="tipo"><option value="Deposito">Depósito al banco</option><option value="Pago Proveedor">Pago a proveedor</option></select></div>
          <div class="campo"><label for="mv-monto">Monto ($)</label><input class="input" id="mv-monto" name="monto" type="number" min="1" step="1" inputmode="numeric"></div>
        </div>
        <div class="campo"><label for="mv-motivo">Motivo</label><input class="input" id="mv-motivo" name="motivo" maxlength="200" placeholder="Ej.: pago a Distribuidora Sur, factura 123"></div>
        <p class="muted" style="margin:0;font-size:12px">Efectivo disponible en caja: <strong>${clp(c.totales.efectivoEsperado)}</strong></p>
        <div class="alerta alerta-error oculto form-error" role="alert"></div>
        <div class="modal-acciones"><button type="button" class="btn btn-secundario" data-cancelar>Cancelar</button><button class="btn btn-primario" type="submit">Registrar</button></div>
      </form>`,
    );
    const form = el.querySelector('form');
    el.querySelector('[data-cancelar]').addEventListener('click', cerrar);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = leerFormulario(form);
      try {
        await conCarga(form.querySelector('[type=submit]'), () =>
          api.post(`/caja/${c.idCaja}/movimientos`, { tipo: d.tipo, monto: d.monto === '' ? undefined : Number(d.monto), motivo: d.motivo }),
        );
        window.dispatchEvent(new Event('caja:cambio'));
        cerrar();
        toast('Movimiento registrado');
        cargar();
      } catch (err) {
        mostrarErroresFormulario(form, err);
      }
    });
  }

  function cerrarCaja(c) {
    const esperado = c.totales.efectivoEsperado;
    const { el, cerrar } = abrirModal(
      `Cerrar caja · Turno ${c.turno}`,
      html`<form class="form" novalidate>
        <p class="muted" style="margin:0">Cuenta el efectivo de la caja e ingresa la cantidad de billetes y monedas.</p>
        <div class="denoms">${DENOMINACIONES.map(
          (d) => html`<div class="denom"><label for="d-${d}">${clp(d)}</label><input id="d-${d}" data-denom="${d}" type="number" min="0" step="1" inputmode="numeric" placeholder="0"></div>`,
        )}</div>
        <div class="totales">
          <span class="muted">Efectivo contado</span><span class="num total" id="contado">${clp(0)}</span>
          <span class="muted">Efectivo esperado</span><span class="num">${clp(esperado)}</span>
          <span><strong>Diferencia</strong></span><strong class="num" id="diferencia">${signo(-esperado)}</strong>
        </div>
        <div class="alerta alerta-error oculto form-error" role="alert"></div>
        <div class="modal-acciones"><button type="button" class="btn btn-secundario" data-cancelar>Cancelar</button><button class="btn btn-primario" type="submit">Cerrar caja</button></div>
      </form>`,
    );
    const form = el.querySelector('form');
    const contado = () => [...form.querySelectorAll('[data-denom]')].reduce((s, i) => s + Number(i.dataset.denom) * Math.max(0, Math.floor(Number(i.value) || 0)), 0);
    const actualizar = () => {
      const total = contado();
      const dif = total - esperado;
      el.querySelector('#contado').textContent = clp(total);
      const d = el.querySelector('#diferencia');
      d.textContent = dif === 0 ? 'Cuadrada' : `${signo(dif)} ${dif < 0 ? '(faltante)' : '(sobrante)'}`;
      d.className = `num ${dif === 0 ? 'diff-ok' : 'diff-mal'}`;
    };
    form.addEventListener('input', actualizar);
    actualizar();
    el.querySelector('[data-cancelar]').addEventListener('click', cerrar);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const r = await conCarga(form.querySelector('[type=submit]'), () => api.post(`/caja/${c.idCaja}/cerrar`, { saldoContado: contado() }));
        cerrar();
        const dif = r.totales.diferencia;
        toast(dif === 0 ? 'Caja cerrada y cuadrada' : `Caja cerrada con diferencia de ${signo(dif)}`, dif === 0 ? 'ok' : 'error');
        window.dispatchEvent(new Event('caja:cambio'));
        cargar();
      } catch (err) {
        mostrarErroresFormulario(form, err);
      }
    });
  }

  function pintarVentas(ventas) {
    render(
      document.getElementById('ventas-turno'),
      html`<h2 class="titulo" style="margin:8px 0 10px;font-size:18px">Ventas del turno</h2>
        <div class="card" style="padding:6px">${ventas.length
          ? html`<div class="tabla-wrap"><table class="tabla" style="min-width:520px">
              <thead><tr><th>Hora</th><th>Venta</th><th>Origen</th><th>Pago</th><th class="num">Propina</th><th class="num">Total pagado</th><th></th></tr></thead>
              <tbody>${ventas.map(
                (v) => html`<tr><td>${hora(v.fechaHoraPago)}</td><td>N° ${v.idVenta}</td>
                  <td>${v.idMesa ? `Mesa ${v.idMesa}` : 'Para llevar'} · #${v.numeroPedido}</td><td>${v.metodos}</td>
                  <td class="num">${clp(v.propina)}</td><td class="num"><strong>${clp(v.totalPagado)}</strong></td>
                  <td><a class="btn btn-secundario btn-sm" href="/pages/comprobante.html?venta=${v.idVenta}">Ver</a></td></tr>`,
              )}</tbody></table></div>`
          : html`<div class="vacio">Aún no hay ventas en este turno.</div>`}</div>`,
    );
  }

  function pintarHistorial(lista) {
    render(
      document.getElementById('historial'),
      lista.length
        ? html`<table class="tabla">
            <thead><tr><th>Apertura</th><th>Cierre</th><th>Turno</th><th>Cajero</th><th class="num">Cobrado</th><th class="num">Esperado</th><th class="num">Contado</th><th class="num">Diferencia</th></tr></thead>
            <tbody>${lista.map(
              (c) => html`<tr>
                <td>${fechaHora(c.fechaHora)}</td><td>${c.estado === 'Abierta' ? html`<span class="badge badge-ok">Abierta</span>` : fechaHora(c.fechaHoraCierre)}</td>
                <td>${c.turno}</td><td>${c.cajero}</td><td class="num">${clp(c.totalCobrado)}</td><td class="num">${clp(c.efectivoEsperado)}</td>
                <td class="num">${c.saldoContado === null ? '–' : clp(c.saldoContado)}</td>
                <td class="num ${c.diferencia === null ? '' : c.diferencia === 0 ? 'diff-ok' : 'diff-mal'}">${c.diferencia === null ? '–' : signo(c.diferencia)}</td>
              </tr>`,
            )}</tbody></table>`
        : html`<div class="vacio">Aún no hay turnos registrados.</div>`,
    );
  }

  await cargar();
  // Cada 15 s: ventas y movimientos hechos en otros dispositivos (conserva lo escrito en el formulario)
  refrescoAutomatico(() => conservarCampos(contenido, cargar), 15000);
}
