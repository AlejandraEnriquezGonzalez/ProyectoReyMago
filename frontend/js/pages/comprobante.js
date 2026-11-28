import { api } from '../api.js';
import { ICONOS } from '../iconos.js';
import { montarLayout } from '../layout.js';
import { almacen, clp, confirmar, crudo, html, render, toast } from '../ui.js';

/** RF-07: comprobante interno de venta (sin validez tributaria). */
const ctx = await montarLayout({ activo: 'mesas' });
const params = new URLSearchParams(location.search);

if (ctx) {
  try {
    const c = params.get('venta') ? await api.get(`/ventas/${Number(params.get('venta'))}`) : await api.get(`/ventas/pedido/${Number(params.get('pedido'))}`);
    const faltantes = almacen.leer('aviso-faltantes', []);
    almacen.borrar('aviso-faltantes');
    const fecha = new Date(c.fechaHoraPago).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' });

    render(
      ctx.contenido,
      html`<div class="no-print" style="display:flex;gap:8px;flex-wrap:wrap">
          <a class="btn btn-volver" href="${c.tipoPedido === 'Para Llevar' ? '/pages/para-llevar.html' : '/pages/mesas.html'}">${crudo(ICONOS.volver)} ${c.tipoPedido === 'Para Llevar' ? 'Nuevo pedido para llevar' : 'Mesas'}</a>
        </div>
        <div class="alerta alerta-ok no-print">Pago registrado. El comprobante se envió a la impresora de Caja/Barra.</div>
        ${faltantes.length
          ? html`<div class="alerta alerta-error no-print">Atención inventario: no había stock suficiente para descontar
              ${faltantes.map((f) => `${f.cantidad} × ${f.producto}`).join(', ')}. Avisa al Administrador o Jefe de Local para regularizarlo.</div>`
          : ''}
        <article class="card" style="max-width:420px;width:100%;align-self:center;display:flex;flex-direction:column;gap:10px">
          <div style="text-align:center">
            <img src="/assets/logo.png" alt="" style="width:64px;height:64px;border-radius:50%">
            <h1 class="titulo" style="margin:4px 0 0;font-size:20px">Rey Mago</h1>
            <div style="font-weight:800;font-size:13px">Comprobante interno de venta</div>
            <div class="muted" style="font-size:12px">Sin validez tributaria</div>
          </div>
          <div class="mesa-fila" style="font-size:13px"><strong>Venta N° ${c.idVenta}</strong><span>${fecha}</span></div>
          <div class="muted" style="font-size:13px">${c.mesa ? `Mesa ${c.mesa}` : 'Para llevar'} · Pedido #${c.numeroPedido} · Atendió: ${c.vinculadoCaja ? 'Caja' : c.responsable}</div>
          <div style="border-top:1px dashed var(--border);padding-top:8px;display:flex;flex-direction:column;gap:4px">
            ${c.items.map(
              (it) => html`<div class="cuenta-linea"><strong>${it.cantidad}×</strong><span class="nombre">${it.producto}${it.cantidad > 1 ? html` <span class="muted" style="font-size:11.5px">(${clp(it.precioUnitario)} c/u)</span>` : ''}</span><span class="num">${clp(it.subtotal)}</span></div>`,
            )}
          </div>
          <div class="totales" style="border-top:1px dashed var(--border);padding-top:8px">
            <span class="muted">Subtotal neto</span><span class="num">${clp(c.neto)}</span>
            <span class="muted">IVA (19%)</span><span class="num">${clp(c.iva)}</span>
            <span><strong>Total</strong></span><strong class="num">${clp(c.total)}</strong>
            <span class="muted">Propina</span><span class="num">${clp(c.propina)}</span>
            <span><strong>Total pagado</strong></span><span class="num total">${clp(c.totalPagado)}</span>
          </div>
          <div class="totales" style="border-top:1px dashed var(--border);padding-top:8px">
            ${c.pagos.map((p) => html`<span class="muted">${p.metodoPago}</span><span class="num">${clp(p.monto)}</span>`)}
          </div>
        </article>
        <div class="no-print" style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
          <button class="btn btn-secundario" id="btn-reimprimir">Reimprimir en Caja</button>
          <button class="btn btn-secundario" id="btn-imprimir">Imprimir desde este equipo</button>
        </div>`,
    );
    document.getElementById('btn-imprimir').addEventListener('click', () => window.print());
    document.getElementById('btn-reimprimir').addEventListener('click', async () => {
      if (!(await confirmar('Reimprimir comprobante', 'Se imprimirá una COPIA del mismo comprobante (no se crea otra venta).', 'Reimprimir'))) return;
      try {
        await api.post(`/ventas/${c.idVenta}/reimprimir`);
        toast('Copia enviada a la impresora');
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  } catch (err) {
    render(ctx.contenido, html`<div class="card vacio">${err.message}. <a href="/pages/mesas.html">Volver</a></div>`);
  }
}
