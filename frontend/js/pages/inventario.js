import { api } from '../api.js';
import { ICONOS } from '../iconos.js';
import { montarLayout } from '../layout.js';
import {
  abrirModal,
  clp,
  conCarga,
  confirmar,
  crudo,
  enviarConAlertaDeCosto,
  html,
  leerFormulario,
  mostrarErroresFormulario,
  conservarCampos,
  refrescoAutomatico,
  render,
  toast,
} from '../ui.js';

/** Inventario (Admin y Jefe): stock, lotes e ingresos (RF-09), movimientos (RF-11), conteo físico (RF-15) y alertas. */
const ctx = await montarLayout({ activo: 'inventario', permiso: 'inventario:gestionar' });
const fechaHora = (f) => (f ? new Date(f).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' }) : '–');
const signo = (n) => (n > 0 ? `+${n}` : String(n));
const vence = (l) =>
  l.fechaVencimiento
    ? html`<span class="badge ${l.vencido ? 'badge-pend' : l.diasParaVencer <= 10 ? 'badge-ocupada' : 'badge-off'}">${l.vencido ? 'Vencido' : `${l.diasParaVencer} días`}</span> ${l.fechaVencimiento}`
    : html`<span class="muted">No vence</span>`;

function modalFormulario(titulo, campos, textoBoton, enviar) {
  const { el, cerrar } = abrirModal(
    titulo,
    html`<form class="form" novalidate>${campos}
      <div class="alerta alerta-error oculto form-error" role="alert"></div>
      <div class="modal-acciones"><button type="button" class="btn btn-secundario" data-cancelar>Cancelar</button><button type="submit" class="btn btn-primario">${textoBoton}</button></div>
    </form>`,
  );
  const form = el.querySelector('form');
  el.querySelector('[data-cancelar]').addEventListener('click', cerrar);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const listo = await conCarga(form.querySelector('[type=submit]'), () => enviar(leerFormulario(form)));
      if (listo !== false) cerrar(); // false: se canceló la alerta y el formulario sigue abierto
    } catch (err) {
      mostrarErroresFormulario(form, err);
    }
  });
  return form;
}

const num = (v) => (v === '' || v === undefined ? undefined : Number(v));

// ======================= Stock =======================
async function vistaStock(cont) {
  const stock = await api.get('/inventario/stock');
  const normalizar = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  render(
    cont,
    html`<div class="card filtros">
        <div class="campo" style="flex:1 1 320px"><label for="s-buscar">Buscar</label>
          <input class="input" id="s-buscar" type="search" placeholder="Producto o categoría…" autocomplete="off"></div>
        <label class="check"><input type="checkbox" id="s-alerta"> Solo con alerta (stock bajo, por vencer o vencido)</label>
      </div>
      <div class="card" style="padding:6px"><div class="tabla-wrap" id="tabla-stock"></div></div>
      <p class="muted" style="margin:0;font-size:12px">Disponible = stock no vencido − unidades en pedidos abiertos. "Valorizado" usa el costo de compra de cada lote.</p>`,
  );
  const buscador = cont.querySelector('#s-buscar');
  const soloAlerta = cont.querySelector('#s-alerta');

  function pintar() {
    const t = normalizar(buscador.value.trim());
    const lista = stock.filter(
      (p) => (!t || normalizar(`${p.nombre} ${p.categoria}`).includes(t)) && (!soloAlerta.checked || p.stockBajo || p.porVencer || p.stockVencido > 0),
    );
    render(
      cont.querySelector('#tabla-stock'),
      !stock.length
        ? html`<div class="vacio">No hay productos que controlen inventario. Actívalo en el Menú o crea uno al ingresar mercadería.</div>`
        : !lista.length
          ? html`<div class="vacio">Ningún producto coincide con la búsqueda.</div>`
          : html`<table class="tabla">
          <thead><tr><th>Producto</th><th class="num">Vigente</th><th class="num">Reservado</th><th class="num">Disponible</th><th class="num">Mínimo</th><th class="num">Vencido</th><th>Próximo vencimiento</th><th class="num">Valorizado</th></tr></thead>
          <tbody>${lista.map(
            (p) => html`<tr>
              <td><strong>${p.nombre}</strong><br><span class="muted" style="font-size:11.5px">${p.categoria}</span></td>
              <td class="num">${p.stockVigente}</td><td class="num">${p.reservado}</td>
              <td class="num"><strong>${p.disponible}</strong> ${p.stockBajo ? html`<span class="badge badge-pend">Stock bajo</span>` : ''}</td>
              <td class="num">${p.stockMinimo}</td>
              <td class="num">${p.stockVencido ? html`<span class="badge badge-pend">${p.stockVencido}</span>` : '0'}</td>
              <td>${p.proximoVencimiento ? html`${p.porVencer ? html`<span class="badge badge-ocupada">Pronto</span> ` : ''}${p.proximoVencimiento}` : html`<span class="muted">–</span>`}</td>
              <td class="num">${clp(p.valorizado)}</td>
            </tr>`,
          )}</tbody></table>`,
    );
  }
  buscador.addEventListener('input', pintar);
  soloAlerta.addEventListener('change', pintar);
  pintar();
  buscador.focus();
}

// ======================= Lotes =======================
async function vistaLotes(cont) {
  const [lotes, stock, proveedores, categorias] = await Promise.all([
    api.get('/inventario/lotes'),
    api.get('/inventario/stock'),
    api.get('/proveedores'),
    api.get('/categorias'),
  ]);
  const filtro = { producto: '', soloStock: true };
  render(
    cont,
    html`<div class="card filtros">
        <div class="campo"><label for="f-prod">Producto</label>
          <select class="input" id="f-prod"><option value="">Todos</option>${stock.map((p) => html`<option value="${p.idProducto}">${p.nombre}</option>`)}</select></div>
        <label class="check"><input type="checkbox" id="f-stock" checked> Solo lotes con stock</label>
        <button class="btn btn-dorado" id="btn-ingreso">${crudo(ICONOS.mas)} Ingresar mercadería</button>
      </div>
      <div class="card" style="padding:6px"><div class="tabla-wrap" id="tabla"></div></div>`,
  );
  function pintar() {
    const lista = lotes.filter((l) => (!filtro.producto || l.idProducto === Number(filtro.producto)) && (!filtro.soloStock || l.stockActual > 0));
    render(
      cont.querySelector('#tabla'),
      lista.length
        ? html`<table class="tabla">
            <thead><tr><th>Lote</th><th>Producto</th><th>Proveedor</th><th>Documento</th><th>Ingreso</th><th>Vencimiento</th><th class="num">Inicial</th><th class="num">Stock</th><th class="num">Costo u.</th></tr></thead>
            <tbody>${lista.map(
              (l) => html`<tr><td>${l.idLote}</td><td><strong>${l.producto}</strong></td><td>${l.proveedor}</td><td>${l.nroDocumentoCompra ?? ''}</td>
                <td>${fechaHora(l.fechaIngreso)}</td><td>${vence(l)}</td><td class="num">${l.cantidadInicial}</td><td class="num"><strong>${l.stockActual}</strong></td><td class="num">${clp(l.costoUnitario)}</td></tr>`,
            )}</tbody></table>`
        : html`<div class="vacio">No hay lotes.</div>`,
    );
  }
  cont.querySelector('#f-prod').addEventListener('change', (e) => ((filtro.producto = e.target.value), pintar()));
  cont.querySelector('#f-stock').addEventListener('change', (e) => ((filtro.soloStock = e.target.checked), pintar()));
  cont.querySelector('#btn-ingreso').addEventListener('click', () => {
    const form = modalFormulario(
      'Ingresar mercadería',
      html`<div class="campo"><label for="i-prod">Producto</label>
          <select class="input" id="i-prod" name="idProducto">
            ${stock.map((p) => html`<option value="${p.idProducto}">${p.nombre}</option>`)}
            <option value="nuevo" ${stock.length ? '' : html`selected`}>+ Nuevo producto…</option>
          </select></div>
        <fieldset class="card form ${stock.length ? 'oculto' : ''}" data-nuevo-prod style="border:1px dashed var(--border);margin:0;padding:12px 14px">
          <legend class="label" style="padding:0 6px">Producto nuevo (quedará disponible para la venta)</legend>
          <div class="campo"><label for="i-pnom">Nombre</label><input class="input" id="i-pnom" name="productoNombre" maxlength="60"></div>
          <div class="form-fila">
            <div class="campo"><label for="i-pcat">Categoría</label>
              <select class="input" id="i-pcat" name="productoIdCategoria">${categorias.map((c) => html`<option value="${c.idCategoria}">${c.nombreCategoria} (${c.impresoraDestino})</option>`)}</select></div>
            <div class="campo"><label for="i-ppre">Precio de venta con IVA ($)</label><input class="input" id="i-ppre" name="productoPrecioVenta" type="number" min="1" step="1" inputmode="numeric"></div>
          </div>
          <label class="check"><input type="checkbox" id="i-pcontrola" name="productoControlaInventario" checked> Controla inventario (descuenta stock por lotes)</label>
          <div class="campo" data-con-inventario><label for="i-pmin">Stock mínimo (alerta de stock bajo)</label><input class="input" id="i-pmin" name="productoStockMinimo" type="number" min="0" step="1" inputmode="numeric"></div>
          <p class="muted oculto" data-sin-inventario style="margin:0;font-size:12px">Sin control de inventario el producto no tiene lotes: solo se creará el producto (por ejemplo, café o jugos preparados).</p>
        </fieldset>
        <div data-lote style="display:flex;flex-direction:column;gap:14px">
          <div class="form-fila">
            <div class="campo"><label for="i-prov">Proveedor</label>
              <select class="input" id="i-prov" name="idProveedor">${proveedores.map((p) => html`<option value="${p.idProveedor}">${p.nombreProveedor}</option>`)}<option value="nuevo">+ Nuevo proveedor…</option></select></div>
            <div class="campo oculto" data-nuevo-prov><label for="i-np">Nombre del nuevo proveedor</label><input class="input" id="i-np" name="nuevoProveedor" maxlength="60"></div>
            <div class="campo"><label for="i-doc">N° factura o documento</label><input class="input" id="i-doc" name="nroDocumentoCompra" maxlength="30"></div>
          </div>
          <div class="form-fila">
            <div class="campo"><label for="i-cant">Cantidad</label><input class="input" id="i-cant" name="cantidad" type="number" min="1" step="1" inputmode="numeric"></div>
            <div class="campo"><label for="i-costo">Costo unitario sin IVA ($)</label><input class="input" id="i-costo" name="costoUnitario" type="number" min="0" step="1" inputmode="numeric"></div>
            <div class="campo"><label for="i-venc">Vence (vacío si no vence)</label><input class="input" id="i-venc" name="fechaVencimiento" type="date"></div>
          </div>
        </div>`,
      'Registrar ingreso',
      async (d) => {
        const nuevo = d.idProducto === 'nuevo';
        if (nuevo && !d.productoControlaInventario) {
          // Producto sin control de inventario: se crea solo el producto (no tiene lotes).
          try {
            await api.post('/inventario/productos', {
              nombre: d.productoNombre,
              idCategoria: Number(d.productoIdCategoria),
              precioVenta: num(d.productoPrecioVenta),
              controlaInventario: false,
            });
          } catch (err) {
            const nombres = { nombre: 'productoNombre', idCategoria: 'productoIdCategoria', precioVenta: 'productoPrecioVenta' };
            if (err.detalles) err.detalles = Object.fromEntries(Object.entries(err.detalles).map(([k, v]) => [nombres[k] ?? k, v]));
            throw err;
          }
          toast(`Producto "${d.productoNombre}" creado (sin control de inventario)`);
          mostrar('lotes');
          return;
        }
        const lote = {
          idProducto: nuevo ? undefined : Number(d.idProducto),
          ...(nuevo
            ? {
                productoNombre: d.productoNombre,
                productoIdCategoria: Number(d.productoIdCategoria),
                productoPrecioVenta: num(d.productoPrecioVenta),
                productoStockMinimo: num(d.productoStockMinimo),
              }
            : {}),
          idProveedor: d.idProveedor === 'nuevo' ? undefined : Number(d.idProveedor),
          nuevoProveedor: d.idProveedor === 'nuevo' ? d.nuevoProveedor : null,
          nroDocumentoCompra: d.nroDocumentoCompra,
          cantidad: num(d.cantidad),
          costoUnitario: num(d.costoUnitario),
          fechaVencimiento: d.fechaVencimiento || null,
        };
        const guardado = await enviarConAlertaDeCosto((extra) => api.post('/inventario/lotes', { ...lote, ...extra }));
        if (!guardado) return false;
        toast(nuevo ? `Producto "${d.productoNombre}" creado e ingreso registrado` : 'Ingreso registrado');
        mostrar('lotes');
      },
    );
    const selProd = form.querySelector('#i-prod');
    const controla = form.querySelector('#i-pcontrola');
    const boton = form.querySelector('[type=submit]');
    /** Muestra u oculta las secciones según producto nuevo y control de inventario. */
    const sincronizar = () => {
      const nuevo = selProd.value === 'nuevo';
      const sinLote = nuevo && !controla.checked;
      form.querySelector('[data-nuevo-prod]').classList.toggle('oculto', !nuevo);
      form.querySelector('[data-con-inventario]').classList.toggle('oculto', !controla.checked);
      form.querySelector('[data-sin-inventario]').classList.toggle('oculto', controla.checked);
      form.querySelector('[data-lote]').classList.toggle('oculto', sinLote);
      boton.textContent = sinLote ? 'Crear producto' : 'Registrar ingreso';
    };
    selProd.addEventListener('change', sincronizar);
    controla.addEventListener('change', sincronizar);
    sincronizar();
    form.querySelector('#i-prov').addEventListener('change', (e) =>
      form.querySelector('[data-nuevo-prov]').classList.toggle('oculto', e.target.value !== 'nuevo'),
    );
  });
  pintar();
}

// ======================= Movimientos =======================
async function vistaMovimientos(cont) {
  const stock = await api.get('/inventario/stock');
  render(
    cont,
    html`<form class="card filtros" id="f-mov">
        <div class="campo"><label for="m-prod">Producto</label><select class="input" id="m-prod" name="producto"><option value="">Todos</option>${stock.map((p) => html`<option value="${p.idProducto}">${p.nombre}</option>`)}</select></div>
        <div class="campo"><label for="m-tipo">Tipo</label><select class="input" id="m-tipo" name="tipo"><option value="">Todos</option>${['Ingreso', 'Venta', 'Merma', 'Ajuste'].map((t) => html`<option>${t}</option>`)}</select></div>
        <div class="campo"><label for="m-desde">Desde</label><input class="input" id="m-desde" name="desde" type="date"></div>
        <div class="campo"><label for="m-hasta">Hasta</label><input class="input" id="m-hasta" name="hasta" type="date"></div>
      </form>
      <div class="card" style="padding:6px"><div class="tabla-wrap" id="tabla"></div></div>`,
  );
  const form = cont.querySelector('#f-mov');
  async function cargar() {
    const params = new URLSearchParams(Object.entries(leerFormulario(form)).filter(([, v]) => v));
    const movs = await api.get(`/inventario/movimientos?${params}`);
    render(
      cont.querySelector('#tabla'),
      movs.length
        ? html`<table class="tabla">
            <thead><tr><th>Fecha</th><th>Tipo</th><th>Producto</th><th>Lote</th><th class="num">Cantidad</th><th>Motivo</th><th>Detalle</th><th>Responsable</th></tr></thead>
            <tbody>${movs.map(
              (mv) => html`<tr><td>${fechaHora(mv.fechaHora)}</td><td><span class="badge ${mv.cantidad > 0 ? 'badge-ok' : mv.tipoMovimiento === 'Merma' ? 'badge-pend' : 'badge-off'}">${mv.tipoMovimiento}</span></td>
                <td>${mv.producto}</td><td>${mv.idLote}</td><td class="num"><strong>${signo(mv.cantidad)}</strong></td><td>${mv.motivo ?? ''}</td>
                <td>${mv.numeroPedido ? `Pedido #${mv.numeroPedido}` : ''}${mv.observacion ? html`<span class="muted"> ${mv.observacion}</span>` : ''}</td><td>${mv.usuario}</td></tr>`,
            )}</tbody></table>`
        : html`<div class="vacio">Sin movimientos para el filtro.</div>`,
    );
  }
  form.addEventListener('change', cargar);
  await cargar();
}

// ======================= Conteo físico =======================
async function vistaConteo(cont) {
  const [lotes, conteos] = await Promise.all([api.get('/inventario/lotes?conStock=false'), api.get('/inventario/conteos')]);
  const pendientes = conteos.filter((c) => c.estado === 'Pendiente');
  render(
    cont,
    html`<form class="card form" id="f-conteo" style="max-width:640px" novalidate>
        <h2 class="titulo" style="margin:0;font-size:17px">Registrar conteo</h2>
        <div class="form-fila">
          <div class="campo"><label for="c-lote">Lote</label>
            <select class="input" id="c-lote" name="idLote">${lotes.map((l) => html`<option value="${l.idLote}">${l.producto} · lote ${l.idLote} · sistema ${l.stockActual}${l.vencido ? ' · vencido' : ''}</option>`)}</select></div>
          <div class="campo"><label for="c-cant">Cantidad contada</label><input class="input" id="c-cant" name="cantidadContada" type="number" min="0" step="1" inputmode="numeric"></div>
        </div>
        <p class="muted" style="margin:0;font-size:12px">El stock no cambia hasta que se confirme el ajuste con un motivo.</p>
        <div class="alerta alerta-error oculto form-error" role="alert"></div>
        <div><button class="btn btn-primario" type="submit">Registrar conteo</button></div>
      </form>
      <h2 class="titulo" style="margin:4px 0 0;font-size:17px">Diferencias por confirmar (${pendientes.length})</h2>
      <div class="card" style="padding:6px"><div class="tabla-wrap">${pendientes.length
        ? html`<table class="tabla"><thead><tr><th>Fecha</th><th>Producto</th><th>Lote</th><th class="num">Sistema</th><th class="num">Contado</th><th class="num">Diferencia</th><th>Contó</th><th></th></tr></thead>
            <tbody>${pendientes.map(
              (c) => html`<tr><td>${fechaHora(c.fechaHora)}</td><td>${c.producto}</td><td>${c.idLote}</td><td class="num">${c.stockSistema}</td><td class="num">${c.cantidadContada}</td>
                <td class="num ${c.diferencia < 0 ? 'diff-mal' : 'diff-ok'}"><strong>${signo(c.diferencia)}</strong></td><td>${c.usuario}</td>
                <td><div class="acciones"><button class="btn btn-primario btn-sm" data-confirmar="${c.idConteo}">Ajustar</button><button class="btn btn-secundario btn-sm" data-descartar="${c.idConteo}">Descartar</button></div></td></tr>`,
            )}</tbody></table>`
        : html`<div class="vacio">No hay diferencias pendientes.</div>`}</div></div>
      <h2 class="titulo" style="margin:4px 0 0;font-size:17px">Historial de conteos</h2>
      <div class="card" style="padding:6px"><div class="tabla-wrap">${conteos.length
        ? html`<table class="tabla"><thead><tr><th>Fecha</th><th>Producto</th><th>Lote</th><th class="num">Sistema</th><th class="num">Contado</th><th class="num">Diferencia</th><th>Estado</th><th>Contó</th></tr></thead>
            <tbody>${conteos.map(
              (c) => html`<tr><td>${fechaHora(c.fechaHora)}</td><td>${c.producto}</td><td>${c.idLote}</td><td class="num">${c.stockSistema}</td><td class="num">${c.cantidadContada}</td>
                <td class="num">${signo(c.diferencia)}</td><td><span class="badge ${c.estado === 'Pendiente' ? 'badge-ocupada' : c.estado === 'Ajustado' ? 'badge-ok' : 'badge-off'}">${c.estado}</span></td><td>${c.usuario}</td></tr>`,
            )}</tbody></table>`
        : html`<div class="vacio">Aún no hay conteos.</div>`}</div></div>`,
  );
  const form = cont.querySelector('#f-conteo');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = leerFormulario(form);
    try {
      const c = await conCarga(form.querySelector('[type=submit]'), () =>
        api.post('/inventario/conteos', { idLote: Number(d.idLote), cantidadContada: num(d.cantidadContada) }),
      );
      toast(c.diferencia === 0 ? 'Conteo sin diferencias' : `Diferencia de ${signo(c.diferencia)} registrada: confírmala para ajustar`);
      mostrar('conteo');
    } catch (err) {
      mostrarErroresFormulario(form, err);
    }
  });
  cont.querySelectorAll('[data-confirmar]').forEach((b) =>
    b.addEventListener('click', () => {
      const c = pendientes.find((x) => x.idConteo === Number(b.dataset.confirmar));
      modalFormulario(
        'Confirmar ajuste de inventario',
        html`<p style="margin:0">${c.producto} · lote ${c.idLote}: sistema ${c.stockSistema}, contado ${c.cantidadContada} → ajuste de <strong>${signo(c.diferencia)}</strong>.</p>
          ${c.stockSistema + c.diferencia > c.cantidadInicialLote ? html`<div class="alerta alerta-error">El lote ingresó con ${c.cantidadInicialLote} unidades: el ajuste llegará solo hasta ahí. Ingresa el exceso como un lote nuevo.</div>` : ''}
          <div class="campo"><label for="a-mot">Motivo del ajuste</label><input class="input" id="a-mot" name="motivo" maxlength="100" placeholder="Ej.: faltante detectado en bodega"></div>`,
        'Confirmar ajuste',
        async (d) => {
          const r = await api.post(`/inventario/conteos/${c.idConteo}/confirmar`, d);
          toast(r.excedente ? `Ajuste aplicado (${signo(r.aplicado)}). Sobran ${r.excedente}: regístralas como lote nuevo` : `Ajuste aplicado (${signo(r.aplicado)})`);
          mostrar('conteo');
        },
      );
    }),
  );
  cont.querySelectorAll('[data-descartar]').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!(await confirmar('Descartar conteo', 'El stock no se modificará.', 'Descartar'))) return;
      await api.post(`/inventario/conteos/${b.dataset.descartar}/descartar`).catch((err) => toast(err.message, 'error'));
      mostrar('conteo');
    }),
  );
}

// ======================= Alertas =======================
async function vistaAlertas(cont) {
  const a = await api.get('/inventario/alertas');
  const lotes = await api.get('/inventario/lotes?conStock=true');
  const seccion = (titulo, cuerpo, n) => html`<h2 class="titulo" style="margin:4px 0 0;font-size:17px">${titulo} (${n})</h2><div class="card" style="padding:6px"><div class="tabla-wrap">${cuerpo}</div></div>`;
  render(
    cont,
    html`${seccion(
        'Faltantes de descuento al cobrar',
        a.faltantes.length
          ? html`<table class="tabla"><thead><tr><th>Venta</th><th>Producto</th><th class="num">Vendido</th><th class="num">Descontado</th><th class="num">Pendiente</th><th></th></tr></thead><tbody>${a.faltantes.map(
              (f) => html`<tr><td>N° ${f.idVenta} · #${f.numeroPedido} · ${fechaHora(f.fechaHoraPago)}</td><td>${f.producto}</td><td class="num">${f.vendido}</td><td class="num">${f.descontado}</td>
                <td class="num"><strong>${f.pendiente}</strong></td><td><button class="btn btn-primario btn-sm" data-regularizar="${f.idDetallePedido}">Regularizar</button></td></tr>`,
            )}</tbody></table>`
          : html`<div class="vacio">Sin faltantes.</div>`,
        a.faltantes.length,
      )}
      ${seccion(
        'Stock bajo',
        a.stockBajo.length
          ? html`<table class="tabla"><thead><tr><th>Producto</th><th class="num">Disponible</th><th class="num">Mínimo</th></tr></thead><tbody>${a.stockBajo.map(
              (p) => html`<tr><td>${p.nombre}</td><td class="num"><strong>${p.disponible}</strong></td><td class="num">${p.stockMinimo}</td></tr>`,
            )}</tbody></table>`
          : html`<div class="vacio">Ningún producto bajo el mínimo.</div>`,
        a.stockBajo.length,
      )}
      ${seccion(
        'Próximos a vencer (10 días o menos)',
        a.porVencer.length
          ? html`<table class="tabla"><thead><tr><th>Producto</th><th>Lote</th><th class="num">Stock</th><th>Vencimiento</th></tr></thead><tbody>${a.porVencer.map(
              (l) => html`<tr><td>${l.producto}</td><td>${l.idLote}</td><td class="num">${l.stockActual}</td><td>${vence(l)}</td></tr>`,
            )}</tbody></table>`
          : html`<div class="vacio">Nada por vencer.</div>`,
        a.porVencer.length,
      )}
      ${seccion(
        'Vencidos con stock (retirar y registrar merma "Venció")',
        a.vencidos.length
          ? html`<table class="tabla"><thead><tr><th>Producto</th><th>Lote</th><th class="num">Stock</th><th>Vencimiento</th></tr></thead><tbody>${a.vencidos.map(
              (l) => html`<tr><td>${l.producto}</td><td>${l.idLote}</td><td class="num">${l.stockActual}</td><td>${vence(l)}</td></tr>`,
            )}</tbody></table>`
          : html`<div class="vacio">Sin lotes vencidos con stock.</div>`,
        a.vencidos.length,
      )}`,
  );
  cont.querySelectorAll('[data-regularizar]').forEach((b) =>
    b.addEventListener('click', () => {
      const f = a.faltantes.find((x) => x.idDetallePedido === Number(b.dataset.regularizar));
      const opciones = lotes.filter((l) => l.idProducto === f.idProducto);
      modalFormulario(
        `Regularizar faltante · ${f.producto}`,
        html`<p style="margin:0">Faltan <strong>${f.pendiente}</strong> unidades por descontar de la venta N° ${f.idVenta}. Elige el lote del que salieron realmente (se permiten lotes vencidos).</p>
          ${opciones.length
            ? html`<div class="form-fila">
                <div class="campo"><label for="r-lote">Lote</label><select class="input" id="r-lote" name="idLote">${opciones.map((l) => html`<option value="${l.idLote}">Lote ${l.idLote} · ${l.stockActual} u.${l.vencido ? ' · vencido' : ''}</option>`)}</select></div>
                <div class="campo"><label for="r-cant">Cantidad</label><input class="input" id="r-cant" name="cantidad" type="number" min="1" max="${f.pendiente}" value="${f.pendiente}"></div>
              </div>`
            : html`<div class="alerta alerta-error">No hay lotes con stock de este producto. Registra el ingreso o un conteo antes de regularizar.</div>`}`,
        'Regularizar',
        async (d) => {
          await api.post('/inventario/faltantes/regularizar', { idDetallePedido: f.idDetallePedido, idLote: Number(d.idLote), cantidad: num(d.cantidad) });
          toast('Faltante regularizado');
          mostrar('alertas');
        },
      );
    }),
  );
}

// ======================= Página =======================
const VISTAS = {
  stock: ['Stock', vistaStock],
  lotes: ['Lotes e ingresos', vistaLotes],
  movimientos: ['Movimientos', vistaMovimientos],
  conteo: ['Conteo físico', vistaConteo],
  alertas: ['Alertas', vistaAlertas],
};
let mostrar = () => {};

if (ctx) {
  const resumen = await api.get('/inventario/alertas');
  const nAlertas = resumen.faltantes.length + resumen.stockBajo.length + resumen.porVencer.length + resumen.vencidos.length;
  render(
    ctx.contenido,
    html`<div class="page-head"><div><h1 class="page-titulo">Inventario</h1><p class="page-sub">Stock por lote (FEFO), ingresos, movimientos, conteos y alertas</p></div></div>
      <div class="tabs" role="tablist">${Object.entries(VISTAS).map(
        ([id, [nombre]]) => html`<button class="tab" role="tab" data-tab="${id}" aria-selected="false">${nombre}${id === 'alertas' && nAlertas ? html` <span class="badge badge-pend">${nAlertas}</span>` : ''}</button>`,
      )}</div>
      <div id="vista" style="display:flex;flex-direction:column;gap:14px" role="tabpanel"></div>`,
  );
  const vista = document.getElementById('vista');
  const tabs = ctx.contenido.querySelectorAll('[data-tab]');
  mostrar = async (id) => {
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === id)));
    history.replaceState(null, '', `#${id}`);
    try {
      await VISTAS[id][1](vista);
    } catch (err) {
      toast(err.message, 'error');
    }
  };
  tabs.forEach((t) => t.addEventListener('click', () => mostrar(t.dataset.tab)));
  mostrar(VISTAS[location.hash.slice(1)] ? location.hash.slice(1) : nAlertas ? 'alertas' : 'stock');
  // Cada 30 s actualiza la pestaña abierta (salvo Conteo físico, que es un formulario en curso)
  refrescoAutomatico(async () => {
    const id = ctx.contenido.querySelector('[data-tab][aria-selected="true"]')?.dataset.tab;
    if (id && id !== 'conteo') await conservarCampos(vista, () => VISTAS[id][1](vista));
  }, 30000);
}
