import { api } from '../api.js';
import { montarCatalogo, pintarLineasCarrito } from '../catalogo.js';
import { abrirCobro } from '../cobro.js';
import { ICONOS } from '../iconos.js';
import { montarLayout } from '../layout.js';
import { tienePermiso } from '../sesion.js';
import {
  abrirModal,
  almacen,
  clp,
  conCarga,
  confirmar,
  crudo,
  hora,
  html,
  leerFormulario,
  mostrarErroresFormulario,
  refrescoAutomatico,
  render,
  toast,
  transcurrido,
} from '../ui.js';

/** RF-03/RF-04: toma de pedido. El "nuevo envío" se arma aquí y al enviarlo se generan las comandas. */
const ctx = await montarLayout({ activo: 'mesas', permiso: 'pedidos:mesa' });
const idPedido = Number(new URLSearchParams(location.search).get('id'));

const badgeDestino = (d) => html`<span class="badge ${d === 'Cocina' ? 'badge-cocina' : 'badge-barra'}">${d}</span>`;
const badgeEstado = (e) =>
  html`<span class="badge ${e === 'Entregado' ? 'badge-ok' : e === 'Cancelada' ? 'badge-off' : 'badge-ocupada'}">${e}</span>`;

if (ctx && !idPedido) {
  location.replace('/pages/mesas.html');
} else if (ctx) {
  const { usuario, contenido } = ctx;
  const puedeAnular = tienePermiso(usuario, 'pedidos:anular-enviado');
  const puedeEntregar = tienePermiso(usuario, 'comandas:entregar');
  const claveCarrito = `carrito-${idPedido}`;

  const puedeCobrar = tienePermiso(usuario, 'ventas:cobrar');
  let pedido;
  /** Catálogo + carrito del "nuevo envío" (módulo compartido con Para llevar). */
  let cat;
  let observacion = '';

  render(
    contenido,
    html`<button class="btn btn-volver" id="volver">${crudo(ICONOS.volver)} Mesas</button>
      <div class="page-head" id="cabecera"></div>
      <div class="split">
        <section class="split-main" aria-label="Productos">
          <div class="card" style="display:flex;flex-direction:column;gap:12px">
            <input class="input" id="buscar" type="search" placeholder="Buscar producto…" aria-label="Buscar producto">
            <div class="chips" id="categorias"></div>
            <div class="grid-prod" id="productos"></div>
          </div>
        </section>
        <aside class="split-side">
          <div class="card" id="envio"></div>
          <div class="card" id="cuenta"></div>
        </aside>
      </div>`,
  );
  document.getElementById('volver').addEventListener('click', () => (location.href = '/pages/mesas.html'));

  // ---------- Cabecera ----------
  function pintarCabecera() {
    const titulo = pedido.mesa ? `Mesa ${pedido.mesa.idMesa}` : 'Para llevar';
    render(
      document.getElementById('cabecera'),
      html`<div>
          <h1 class="page-titulo">${titulo} · Pedido #${pedido.numeroPedido}</h1>
          <p class="page-sub">
            ${pedido.vinculadoCaja ? html`<span class="badge badge-caja">Caja</span> ` : ''}Responsable: <strong>${pedido.responsable.nombre}</strong>
            · ${pedido.cantidadComensales ?? '–'} comensales · abierta ${hora(pedido.fechaHoraApertura)} (hace ${transcurrido(pedido.fechaHoraApertura)})
          </p>
        </div>
        ${pedido.estadoPedido === 'Abierto'
          ? html`<div style="display:flex;gap:8px;flex-wrap:wrap">
              ${pedido.mesa ? html`<button class="btn btn-secundario btn-sm" id="btn-comensales">Comensales</button>` : ''}
              <button class="btn btn-peligro btn-sm" id="btn-cancelar">Cancelar pedido</button>
            </div>`
          : html`<span class="badge badge-off">${pedido.estadoPedido}</span>`}`,
    );
    document.getElementById('btn-comensales')?.addEventListener('click', cambiarComensales);
    document.getElementById('btn-cancelar')?.addEventListener('click', cancelarPedido);
  }

  // ---------- Nuevo envío ----------
  function pintarEnvio() {
    const lineas = cat.lineas();
    const destinos = [...new Set(lineas.map((l) => l.producto.impresoraDestino))];
    const cont = document.getElementById('envio');

    if (pedido.estadoPedido !== 'Abierto') {
      render(cont, html`<p class="muted" style="margin:0">El pedido está ${pedido.estadoPedido.toLowerCase()}; no se pueden agregar productos.</p>`);
      return;
    }
    render(
      cont,
      html`<h2 class="titulo" style="margin:0 0 6px;font-size:17px">Nuevo envío</h2>
        ${lineas.length
          ? html`<div id="lineas-carrito"></div>
            <div class="campo" style="margin-top:10px">
              <label for="obs">Observación para Cocina/Barra (opcional)</label>
              <textarea class="input textarea" id="obs" maxlength="200" placeholder="Ej.: sin cebolla · 2 empanadas para llevar">${observacion}</textarea>
            </div>
            <div class="mesa-fila" style="margin-top:10px"><span class="muted">Total del envío</span><strong>${clp(cat.total())}</strong></div>
            <button class="btn btn-primario" id="btn-enviar" style="width:100%;margin-top:10px">Enviar a ${destinos.join(' y ')}</button>
            <button class="btn-link" id="btn-vaciar" style="width:100%;margin-top:4px">Vaciar envío</button>`
          : html`<p class="muted" style="margin:0;font-size:13px">Toca los productos para agregarlos. Al enviar, se imprime una comanda para Cocina y otra para Barra según corresponda.</p>`}`,
    );
    const lc = cont.querySelector('#lineas-carrito');
    if (lc) pintarLineasCarrito(lc, cat);
    cont.querySelector('#obs')?.addEventListener('input', (e) => (observacion = e.target.value));
    cont.querySelector('#btn-vaciar')?.addEventListener('click', () => cat.vaciar());
    cont.querySelector('#btn-enviar')?.addEventListener('click', (e) => enviar(e.currentTarget, lineas));
  }

  async function enviar(boton, lineas) {
    try {
      pedido = await conCarga(boton, () =>
        api.post(`/pedidos/${idPedido}/comandas`, {
          items: lineas.map((l) => ({ idProducto: l.producto.idProducto, cantidad: l.cantidad })),
          observacion: observacion.trim() || null,
        }),
      );
      observacion = '';
      cat.vaciar();
      toast('Pedido enviado. Se imprimirán las comandas en Cocina/Barra');
      await cat.recargar();
      pintarTodo();
    } catch (err) {
      toast(err.message, 'error');
      if (err.status === 409) await cat.recargar();
    }
  }

  // ---------- Cuenta ----------
  function pintarCuenta() {
    const t = pedido.totales;
    const abierto = pedido.estadoPedido === 'Abierto';
    render(
      document.getElementById('cuenta'),
      html`<h2 class="titulo" style="margin:0 0 8px;font-size:17px">Cuenta</h2>
        ${pedido.comandas.length
          ? html`<div style="display:flex;flex-direction:column;gap:10px">${pedido.comandas.map(
              (c) => html`<div class="cuenta-comanda">
                <div class="cuenta-cab">${badgeDestino(c.destino)} ${badgeEstado(c.estadoPreparacion)} <span>${hora(c.fechaHoraEnvio)}</span></div>
                ${c.detalles.map(
                  (d) => html`<div class="cuenta-linea ${d.estado === 'Cancelado' ? 'cancelada' : ''}">
                    <strong>${d.cantidad}×</strong><span class="nombre">${d.producto}</span><span class="num">${clp(d.subtotal)}</span>
                    ${abierto && puedeAnular && d.estado === 'Activo'
                      ? html`<button class="btn-link" data-anular="${d.idDetallePedido}" aria-label="Anular ${d.producto}">Anular</button>`
                      : ''}
                  </div>`,
                )}
                ${c.observacion ? html`<div class="comanda-obs">${c.observacion}</div>` : ''}
                ${abierto && c.estadoPreparacion === 'En Preparación'
                  ? html`<div style="display:flex;gap:6px;flex-wrap:wrap">
                      ${puedeEntregar ? html`<button class="btn btn-dorado btn-sm" data-entregar="${c.idComanda}">Marcar entregado</button>` : ''}
                      <button class="btn btn-secundario btn-sm" data-reimprimir="${c.idComanda}">Reimprimir</button>
                    </div>`
                  : ''}
              </div>`,
            )}</div>`
          : html`<p class="muted" style="margin:0;font-size:13px">Aún no se han enviado productos.</p>`}
        <div class="totales" style="margin-top:12px">
          <span class="muted">Subtotal neto</span><span class="num">${clp(t.neto)}</span>
          <span class="muted">IVA (19%)</span><span class="num">${clp(t.iva)}</span>
          <span><strong>Total</strong></span><span class="num total">${clp(t.bruto)}</span>
          <span class="muted">Propina sugerida (10%)</span><span class="num">${clp(t.propinaSugerida)}</span>
        </div>
        ${abierto && puedeCobrar ? botonCobrar() : ''}
        ${pedido.estadoPedido === 'Pagado' ? html`<a class="btn btn-secundario" style="width:100%;margin-top:12px" href="/pages/comprobante.html?pedido=${pedido.idPedido}">Ver comprobante</a>` : ''}`,
    );
    const cont = document.getElementById('cuenta');
    cont.querySelectorAll('[data-entregar]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await api.patch(`/comandas/${b.dataset.entregar}/entregar`);
          toast('Comanda entregada');
          await recargarPedido();
        } catch (err) {
          toast(err.message, 'error');
        }
      }),
    );
    cont.querySelectorAll('[data-reimprimir]').forEach((b) =>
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
    cont.querySelectorAll('[data-anular]').forEach((b) => b.addEventListener('click', () => anular(Number(b.dataset.anular))));
    cont.querySelector('#btn-cobrar')?.addEventListener('click', cobrar);
  }

  /** Motivo por el que no se puede cobrar todavía (o null si se puede). */
  function bloqueoCobro() {
    if (!cajaAbierta) return 'No hay caja abierta';
    if (usuario.rol === 'Garzón' && pedido.responsable.idUsuario !== usuario.idUsuario) {
      return `La cobra ${pedido.vinculadoCaja ? 'Caja' : pedido.responsable.nombre}`;
    }
    if (pedido.comandasPendientes) return `Faltan ${pedido.comandasPendientes} comanda(s) por entregar`;
    if (!pedido.totales.bruto) return 'No hay productos por cobrar';
    return null;
  }

  function botonCobrar() {
    const motivo = bloqueoCobro();
    return html`<button class="btn btn-dorado" id="btn-cobrar" style="width:100%;margin-top:12px" ${crudo(motivo ? 'disabled' : '')}>
      Cobrar ${clp(pedido.totales.bruto)}</button>
      ${motivo ? html`<p class="muted" style="margin:6px 0 0;font-size:12px;text-align:center">${motivo}</p>` : ''}`;
  }

  async function cobrar() {
    const t = pedido.totales;
    const r = await abrirCobro({
      titulo: `Cobrar ${pedido.mesa ? `mesa ${pedido.mesa.idMesa}` : 'pedido'} · #${pedido.numeroPedido}`,
      consumo: t.bruto,
      neto: t.neto,
      iva: t.iva,
      propinaInicialPct: 10,
      enviar: (dto) => api.post(`/ventas/pedido/${idPedido}/cobrar`, dto),
    });
    if (!r) return;
    almacen.borrar(claveCarrito);
    if (r.faltantes.length) {
      almacen.guardar('aviso-faltantes', r.faltantes);
    }
    location.href = `/pages/comprobante.html?venta=${r.comprobante.idVenta}`;
  }

  function anular(idDetalle) {
    const linea = pedido.comandas.flatMap((c) => c.detalles).find((d) => d.idDetallePedido === idDetalle);
    const { el, cerrar } = abrirModal(
      'Anular producto',
      html`<form class="form" novalidate>
        <p style="margin:0"><strong>${linea.cantidad}× ${linea.producto}</strong>. Se imprimirá la anulación en el área si aún no se entrega.</p>
        <div class="form-fila">
          <div class="campo"><label for="a-cant">Cantidad a anular</label>
            <input class="input" id="a-cant" name="cantidad" type="number" min="1" max="${linea.cantidad}" value="${linea.cantidad}"></div>
          <div class="campo"><label for="a-mot">Motivo</label>
            <input class="input" id="a-mot" name="motivo" maxlength="150" placeholder="Ej.: el cliente cambió de opinión"></div>
        </div>
        <div class="alerta alerta-error oculto form-error" role="alert"></div>
        <div class="modal-acciones">
          <button type="button" class="btn btn-secundario" data-cancelar>Volver</button>
          <button type="submit" class="btn btn-peligro">Anular</button>
        </div>
      </form>`,
    );
    const form = el.querySelector('form');
    el.querySelector('[data-cancelar]').addEventListener('click', cerrar);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = leerFormulario(form);
      try {
        pedido = await conCarga(form.querySelector('[type=submit]'), () =>
          api.post(`/pedidos/${idPedido}/anular`, {
            lineas: [{ idDetallePedido: idDetalle, cantidad: Number(d.cantidad) }],
            motivo: d.motivo,
          }),
        );
        cerrar();
        toast('Producto anulado');
        await cat.recargar();
        pintarTodo();
      } catch (err) {
        mostrarErroresFormulario(form, err);
      }
    });
  }

  function cambiarComensales() {
    const { el, cerrar } = abrirModal(
      'Cantidad de comensales',
      html`<form class="form" novalidate>
        <div class="campo"><label for="c-n">Comensales (máximo ${pedido.mesa.capacidadPersonas})</label>
          <input class="input" id="c-n" name="cantidadComensales" type="number" min="1" max="${pedido.mesa.capacidadPersonas}" value="${pedido.cantidadComensales ?? 1}"></div>
        <div class="alerta alerta-error oculto form-error" role="alert"></div>
        <div class="modal-acciones"><button type="button" class="btn btn-secundario" data-cancelar>Cancelar</button><button class="btn btn-primario" type="submit">Guardar</button></div>
      </form>`,
    );
    const form = el.querySelector('form');
    el.querySelector('[data-cancelar]').addEventListener('click', cerrar);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        pedido = await api.put(`/pedidos/${idPedido}/comensales`, { cantidadComensales: Number(leerFormulario(form).cantidadComensales) });
        cerrar();
        pintarCabecera();
      } catch (err) {
        mostrarErroresFormulario(form, err);
      }
    });
  }

  function cancelarPedido() {
    const conEnvios = pedido.comandas.some((c) => c.detalles.some((d) => d.estado === 'Activo'));
    const { el, cerrar } = abrirModal(
      'Cancelar pedido',
      html`<form class="form" novalidate>
        <p style="margin:0">${conEnvios
          ? 'Se anularán todos los productos enviados (se imprimirá la anulación en Cocina/Barra) y la mesa quedará libre.'
          : 'La mesa quedará libre.'}</p>
        <div class="campo"><label for="x-mot">Motivo</label><input class="input" id="x-mot" name="motivo" maxlength="150" placeholder="Ej.: los clientes se retiraron"></div>
        <div class="alerta alerta-error oculto form-error" role="alert"></div>
        <div class="modal-acciones"><button type="button" class="btn btn-secundario" data-cancelar>Volver</button><button class="btn btn-peligro" type="submit">Cancelar pedido</button></div>
      </form>`,
    );
    const form = el.querySelector('form');
    el.querySelector('[data-cancelar]').addEventListener('click', cerrar);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await conCarga(form.querySelector('[type=submit]'), () => api.post(`/pedidos/${idPedido}/cancelar`, leerFormulario(form)));
        almacen.borrar(claveCarrito);
        location.href = '/pages/mesas.html';
      } catch (err) {
        mostrarErroresFormulario(form, err);
      }
    });
  }

  // ---------- Carga ----------
  let cajaAbierta = false;
  async function recargarPedido() {
    pedido = await api.get(`/pedidos/${idPedido}`);
    pintarCabecera();
    pintarCuenta();
  }
  function pintarTodo() {
    pintarCabecera();
    cat.habilitar(pedido.estadoPedido === 'Abierto');
    pintarEnvio();
    pintarCuenta();
  }

  try {
    const [p, estadoCaja] = await Promise.all([
      api.get(`/pedidos/${idPedido}`),
      puedeCobrar ? api.get('/caja/estado') : Promise.resolve({ abierta: false }),
    ]);
    pedido = p;
    cajaAbierta = estadoCaja.abierta;
    cat = await montarCatalogo({
      buscador: document.getElementById('buscar'),
      categorias: document.getElementById('categorias'),
      productos: document.getElementById('productos'),
      claveAlmacen: claveCarrito,
      alCambiar: () => cat && pintarEnvio(),
    });
    pintarTodo();
    // Otros dispositivos pueden agregar productos, entregar comandas o cobrar: se revisa cada 5 s.
    // El "nuevo envío" (carrito) no se toca, así no se pierde lo que se está eligiendo.
    refrescoAutomatico(async () => {
      const estadoAntes = pedido.estadoPedido;
      await recargarPedido();
      if (pedido.estadoPedido !== estadoAntes) pintarTodo();
    }, 5000);
    // El stock disponible del catálogo cambia con las ventas de otros dispositivos.
    refrescoAutomatico(() => cat.recargar(), 30000);
  } catch (err) {
    render(contenido, html`<div class="card vacio">${err.message}. <a href="/pages/mesas.html">Volver a mesas</a></div>`);
  }
}
