import { api } from '../api.js';
import { montarCatalogo, pintarLineasCarrito } from '../catalogo.js';
import { abrirCobro } from '../cobro.js';
import { montarLayout } from '../layout.js';
import { clp, html, refrescoAutomatico, render, toast } from '../ui.js';

/** Pedido para llevar: se toma en caja y se paga al emitir; al pagar se imprimen las comandas. */
const ctx = await montarLayout({ activo: 'llevar', permiso: 'pedidos:llevar' });

if (ctx) {
  let observacion = '';
  let cajaAbierta = false;
  let cat;

  render(
    ctx.contenido,
    html`<div class="page-head"><div><h1 class="page-titulo">Pedido para llevar</h1><p class="page-sub">Se paga al emitir. Al confirmar el pago se imprimen las comandas en Cocina/Barra y el comprobante.</p></div></div>
      <div id="aviso-caja"></div>
      <div class="split">
        <section class="split-main" aria-label="Productos">
          <div class="card" style="display:flex;flex-direction:column;gap:12px">
            <input class="input" id="buscar" type="search" placeholder="Buscar producto…" aria-label="Buscar producto">
            <div class="chips" id="categorias"></div>
            <div class="grid-prod" id="productos"></div>
          </div>
        </section>
        <aside class="split-side"><div class="card" id="envio"></div></aside>
      </div>`,
  );

  function pintarEnvio() {
    const cont = document.getElementById('envio');
    const lineas = cat?.lineas() ?? [];
    render(
      cont,
      html`<h2 class="titulo" style="margin:0 0 6px;font-size:17px">Pedido</h2>
        ${lineas.length
          ? html`<div id="lineas-carrito"></div>
            <div class="campo" style="margin-top:10px">
              <label for="obs">Observación para Cocina/Barra (opcional)</label>
              <textarea class="input textarea" id="obs" maxlength="200" placeholder="Ej.: sin mayonesa">${observacion}</textarea>
            </div>
            <div class="mesa-fila" style="margin-top:10px"><span class="muted">Total</span><strong style="font-size:18px">${clp(cat.total())}</strong></div>
            <button class="btn btn-dorado" id="btn-cobrar" style="width:100%;margin-top:10px" ${cajaAbierta ? html`` : html`disabled`}>Cobrar y enviar</button>
            ${cajaAbierta ? '' : html`<p class="muted" style="margin:6px 0 0;font-size:12px;text-align:center">No hay caja abierta</p>`}
            <button class="btn-link" id="btn-vaciar" style="width:100%;margin-top:4px">Vaciar</button>`
          : html`<p class="muted" style="margin:0;font-size:13px">Toca los productos para agregarlos al pedido.</p>`}`,
    );
    const lc = cont.querySelector('#lineas-carrito');
    if (lc) pintarLineasCarrito(lc, cat);
    cont.querySelector('#obs')?.addEventListener('input', (e) => (observacion = e.target.value));
    cont.querySelector('#btn-vaciar')?.addEventListener('click', () => cat.vaciar());
    cont.querySelector('#btn-cobrar')?.addEventListener('click', cobrar);
  }

  async function cobrar() {
    const lineas = cat.lineas();
    const consumo = cat.total();
    const neto = Math.round(consumo / 1.19);
    const r = await abrirCobro({
      titulo: 'Cobrar pedido para llevar',
      consumo,
      neto,
      iva: consumo - neto,
      propinaInicialPct: 0,
      enviar: (dto) =>
        api.post('/ventas/para-llevar', {
          items: lineas.map((l) => ({ idProducto: l.producto.idProducto, cantidad: l.cantidad })),
          observacion: observacion.trim() || null,
          ...dto,
        }),
    }).catch((err) => {
      toast(err.message, 'error');
      return null;
    });
    if (!r) {
      await cat.recargar();
      return;
    }
    cat.vaciar();
    location.href = `/pages/comprobante.html?venta=${r.comprobante.idVenta}`;
  }

  const estado = await api.get('/caja/estado');
  cajaAbierta = estado.abierta;
  if (!cajaAbierta) {
    render(document.getElementById('aviso-caja'), html`<div class="alerta alerta-error">No hay caja abierta: abre la caja para poder cobrar pedidos para llevar.</div>`);
  }
  cat = await montarCatalogo({
    buscador: document.getElementById('buscar'),
    categorias: document.getElementById('categorias'),
    productos: document.getElementById('productos'),
    claveAlmacen: 'carrito-llevar',
    alCambiar: () => pintarEnvio(),
  });
  pintarEnvio();
  // Cada 30 s actualiza el stock disponible del catálogo (el carrito se conserva)
  refrescoAutomatico(() => cat.recargar(), 30000);
}
