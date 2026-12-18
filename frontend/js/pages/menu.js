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

/** Catálogo de venta: productos, categorías (con impresora destino) y proveedores. Solo Administrador. */
const ctx = await montarLayout({ activo: 'menu', permiso: 'menu:gestionar' });

const badgeDestino = (d) => html`<span class="badge ${d === 'Cocina' ? 'badge-cocina' : 'badge-barra'}">${d}</span>`;

/** Abre un formulario en un modal; `enviar(datos)` hace la llamada a la API. */
function modalFormulario(titulo, campos, textoBoton, enviar) {
  const { el, cerrar } = abrirModal(
    titulo,
    html`<form class="form" novalidate>
      ${campos}
      <div class="alerta alerta-error oculto form-error" role="alert"></div>
      <div class="modal-acciones">
        <button type="button" class="btn btn-secundario" data-cancelar>Cancelar</button>
        <button type="submit" class="btn btn-primario">${textoBoton}</button>
      </div>
    </form>`,
  );
  const form = el.querySelector('form');
  el.querySelector('[data-cancelar]').addEventListener('click', cerrar);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const listo = await conCarga(form.querySelector('[type=submit]'), () => enviar(leerFormulario(form), form));
      if (listo !== false) cerrar(); // false: se canceló la alerta y el formulario sigue abierto
    } catch (err) {
      mostrarErroresFormulario(form, err);
    }
  });
  return form;
}

const enteroONulo = (v) => (v === '' || v === undefined ? null : Number(v));

// ======================= Productos =======================
async function vistaProductos(cont) {
  const categorias = await api.get('/categorias');
  const filtros = { q: '', categoria: '', disponibilidad: '' };

  render(
    cont,
    html`<div class="card filtros">
        <div class="campo"><label for="f-q">Buscar</label><input class="input" id="f-q" type="search" placeholder="Nombre del producto"></div>
        <div class="campo"><label for="f-cat">Categoría</label>
          <select class="input" id="f-cat"><option value="">Todas</option>
            ${categorias.map((c) => html`<option value="${c.idCategoria}">${c.nombreCategoria}</option>`)}</select></div>
        <div class="campo"><label for="f-disp">Disponibilidad</label>
          <select class="input" id="f-disp"><option value="">Todos</option><option value="true">Disponibles</option><option value="false">No disponibles</option></select></div>
        <button class="btn btn-dorado" id="btn-nuevo">${crudo(ICONOS.mas)} Nuevo producto</button>
      </div>
      <div class="card" style="padding:6px"><div class="tabla-wrap" id="tabla"></div></div>`,
  );
  const tabla = cont.querySelector('#tabla');

  async function cargar() {
    const params = new URLSearchParams(Object.entries(filtros).filter(([, v]) => v));
    const lista = await api.get(`/productos?${params}`);
    if (!lista.length) return render(tabla, html`<div class="vacio">No hay productos que coincidan.</div>`);
    render(
      tabla,
      html`<table class="tabla">
        <thead><tr><th>Producto</th><th>Categoría</th><th>Prepara</th><th class="num">Precio (IVA incl.)</th><th>Inventario</th><th>Disponible</th><th><span class="sr-only">Acciones</span></th></tr></thead>
        <tbody>${lista.map(
          (p) => html`<tr>
            <td><strong>${p.nombre}</strong></td>
            <td>${p.categoria}</td>
            <td>${badgeDestino(p.impresoraDestino)}</td>
            <td class="num">${clp(p.precioVenta)}</td>
            <td>${p.controlaInventario ? html`Sí · mín. ${p.stockMinimo}` : html`<span class="muted">No</span>`}</td>
            <td><label class="switch" title="${p.disponibilidad ? 'Disponible para la venta' : 'No disponible'}">
              <input type="checkbox" data-disp="${p.idProducto}" ${crudo(p.disponibilidad ? 'checked' : '')} aria-label="Disponible: ${p.nombre}"><span></span></label></td>
            <td><div class="acciones"><button class="btn btn-secundario btn-sm" data-editar="${p.idProducto}">Editar</button></div></td>
          </tr>`,
        )}</tbody>
      </table>`,
    );
    tabla.querySelectorAll('[data-editar]').forEach((b) =>
      b.addEventListener('click', () => formulario(lista.find((p) => p.idProducto === Number(b.dataset.editar)))),
    );
    tabla.querySelectorAll('[data-disp]').forEach((chk) =>
      chk.addEventListener('change', async () => {
        try {
          await api.patch(`/productos/${chk.dataset.disp}/disponibilidad`, { disponibilidad: chk.checked });
          toast(chk.checked ? 'Producto disponible para la venta' : 'Producto marcado como no disponible');
        } catch (err) {
          chk.checked = !chk.checked;
          toast(err.message, 'error');
        }
      }),
    );
  }

  function formulario(p) {
    const nuevo = !p;
    const form = modalFormulario(
      nuevo ? 'Nuevo producto' : 'Editar producto',
      html`<div class="campo"><label for="m-nombre">Nombre</label><input class="input" id="m-nombre" name="nombre" maxlength="60" value="${p?.nombre ?? ''}"></div>
        <div class="form-fila">
          <div class="campo"><label for="m-cat">Categoría</label>
            <select class="input" id="m-cat" name="idCategoria">
              ${categorias.map((c) => html`<option value="${c.idCategoria}" ${crudo(c.idCategoria === p?.idCategoria ? 'selected' : '')}>${c.nombreCategoria} (${c.impresoraDestino})</option>`)}
            </select></div>
          <div class="campo"><label for="m-precio">Precio con IVA ($)</label>
            <input class="input" id="m-precio" name="precioVenta" type="number" min="1" max="1000000" step="1" inputmode="numeric" value="${p?.precioVenta ?? ''}"></div>
        </div>
        ${nuevo ? '' : html`<p class="muted" style="margin:0;font-size:12px">Cambiar el precio no modifica los pedidos ya registrados: cada uno conserva el precio con que se pidió.</p>`}
        <label class="check"><input type="checkbox" name="controlaInventario" ${crudo(p?.controlaInventario ? 'checked' : '')}> Controla inventario (descuenta stock por lotes)</label>
        <div class="campo" data-stockmin><label for="m-min">Stock mínimo (alerta de stock bajo)</label>
          <input class="input" id="m-min" name="stockMinimo" type="number" min="0" step="1" inputmode="numeric" value="${p?.stockMinimo ?? ''}"></div>
        ${nuevo ? html`<label class="check"><input type="checkbox" name="disponibilidad" checked> Disponible para la venta</label>` : ''}`,
      nuevo ? 'Crear producto' : 'Guardar cambios',
      async (d) => {
        const datos = {
          nombre: d.nombre,
          idCategoria: Number(d.idCategoria),
          precioVenta: d.precioVenta === '' ? undefined : Number(d.precioVenta),
          controlaInventario: d.controlaInventario,
          stockMinimo: d.controlaInventario ? enteroONulo(d.stockMinimo) : null,
        };
        if (nuevo) datos.disponibilidad = d.disponibilidad;
        if (nuevo) await api.post('/productos', datos);
        else {
          const guardado = await enviarConAlertaDeCosto((extra) =>
            api.put(`/productos/${p.idProducto}`, { ...datos, ...extra }),
          );
          if (!guardado) return false;
        }
        toast(nuevo ? 'Producto creado' : 'Producto actualizado');
        cargar();
      },
    );
    const chk = form.querySelector('[name=controlaInventario]');
    const min = form.querySelector('[data-stockmin]');
    const sync = () => min.classList.toggle('oculto', !chk.checked);
    chk.addEventListener('change', sync);
    sync();
  }

  cont.querySelector('#btn-nuevo').addEventListener('click', () => formulario(null));
  let espera;
  cont.querySelector('#f-q').addEventListener('input', (e) => {
    clearTimeout(espera);
    espera = setTimeout(() => ((filtros.q = e.target.value.trim()), cargar()), 250);
  });
  cont.querySelector('#f-cat').addEventListener('change', (e) => ((filtros.categoria = e.target.value), cargar()));
  cont.querySelector('#f-disp').addEventListener('change', (e) => ((filtros.disponibilidad = e.target.value), cargar()));
  await cargar();
}

// ======================= Categorías =======================
async function vistaCategorias(cont) {
  render(
    cont,
    html`<div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
        <p class="muted" style="margin:0;font-size:13px">La categoría define a qué impresora va cada producto del pedido: <strong>Cocina</strong> o <strong>Barra</strong>.</p>
        <button class="btn btn-dorado" id="btn-nueva">${crudo(ICONOS.mas)} Nueva categoría</button>
      </div>
      <div class="card" style="padding:6px"><div class="tabla-wrap" id="tabla"></div></div>`,
  );
  const tabla = cont.querySelector('#tabla');

  async function cargar() {
    const lista = await api.get('/categorias');
    render(
      tabla,
      html`<table class="tabla" style="min-width:480px">
        <thead><tr><th>Categoría</th><th>Impresora destino</th><th class="num">Productos</th><th><span class="sr-only">Acciones</span></th></tr></thead>
        <tbody>${lista.map(
          (c) => html`<tr>
            <td><strong>${c.nombreCategoria}</strong></td>
            <td>${badgeDestino(c.impresoraDestino)}</td>
            <td class="num">${c.cantidadProductos}</td>
            <td><div class="acciones">
              <button class="btn btn-secundario btn-sm" data-editar="${c.idCategoria}">Editar</button>
              ${c.cantidadProductos === 0 ? html`<button class="btn btn-peligro btn-sm" data-eliminar="${c.idCategoria}">Eliminar</button>` : ''}
            </div></td>
          </tr>`,
        )}</tbody>
      </table>`,
    );
    tabla.querySelectorAll('[data-editar]').forEach((b) =>
      b.addEventListener('click', () => formulario(lista.find((c) => c.idCategoria === Number(b.dataset.editar)))),
    );
    tabla.querySelectorAll('[data-eliminar]').forEach((b) =>
      b.addEventListener('click', async () => {
        const c = lista.find((x) => x.idCategoria === Number(b.dataset.eliminar));
        if (!(await confirmar('Eliminar categoría', `¿Eliminar la categoría "${c.nombreCategoria}"?`, 'Eliminar', true))) return;
        try {
          await api.del(`/categorias/${c.idCategoria}`);
          toast('Categoría eliminada');
          cargar();
        } catch (err) {
          toast(err.message, 'error');
        }
      }),
    );
  }

  function formulario(c) {
    const nueva = !c;
    modalFormulario(
      nueva ? 'Nueva categoría' : 'Editar categoría',
      html`<div class="campo"><label for="m-nc">Nombre</label><input class="input" id="m-nc" name="nombreCategoria" maxlength="40" value="${c?.nombreCategoria ?? ''}"></div>
        <div class="campo"><label for="m-imp">Impresora destino</label>
          <select class="input" id="m-imp" name="impresoraDestino">
            ${['Cocina', 'Barra'].map((d) => html`<option ${crudo(d === c?.impresoraDestino ? 'selected' : '')}>${d}</option>`)}
          </select></div>`,
      nueva ? 'Crear categoría' : 'Guardar cambios',
      async (d) => {
        await (nueva ? api.post('/categorias', d) : api.put(`/categorias/${c.idCategoria}`, d));
        toast(nueva ? 'Categoría creada' : 'Categoría actualizada');
        cargar();
      },
    );
  }

  cont.querySelector('#btn-nueva').addEventListener('click', () => formulario(null));
  await cargar();
}

// ======================= Proveedores =======================
async function vistaProveedores(cont) {
  render(
    cont,
    html`<div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
        <p class="muted" style="margin:0;font-size:13px">Proveedores disponibles al registrar el ingreso de lotes al inventario.</p>
        <button class="btn btn-dorado" id="btn-nuevo-prov">${crudo(ICONOS.mas)} Nuevo proveedor</button>
      </div>
      <div class="card" style="padding:6px"><div class="tabla-wrap" id="tabla"></div></div>`,
  );
  const tabla = cont.querySelector('#tabla');

  async function cargar() {
    const lista = await api.get('/proveedores');
    render(
      tabla,
      html`<table class="tabla" style="min-width:360px">
        <thead><tr><th>Proveedor</th><th><span class="sr-only">Acciones</span></th></tr></thead>
        <tbody>${lista.map(
          (p) => html`<tr><td><strong>${p.nombreProveedor}</strong></td>
            <td><div class="acciones"><button class="btn btn-secundario btn-sm" data-editar="${p.idProveedor}">Editar</button></div></td></tr>`,
        )}</tbody>
      </table>`,
    );
    tabla.querySelectorAll('[data-editar]').forEach((b) =>
      b.addEventListener('click', () => formulario(lista.find((p) => p.idProveedor === Number(b.dataset.editar)))),
    );
  }

  function formulario(p) {
    const nuevo = !p;
    modalFormulario(
      nuevo ? 'Nuevo proveedor' : 'Editar proveedor',
      html`<div class="campo"><label for="m-np">Nombre</label><input class="input" id="m-np" name="nombreProveedor" maxlength="60" value="${p?.nombreProveedor ?? ''}"></div>`,
      nuevo ? 'Crear proveedor' : 'Guardar cambios',
      async (d) => {
        await (nuevo ? api.post('/proveedores', d) : api.put(`/proveedores/${p.idProveedor}`, d));
        toast(nuevo ? 'Proveedor creado' : 'Proveedor actualizado');
        cargar();
      },
    );
  }

  cont.querySelector('#btn-nuevo-prov').addEventListener('click', () => formulario(null));
  await cargar();
}

// ======================= Página =======================
if (ctx) {
  const VISTAS = { productos: ['Productos', vistaProductos], categorias: ['Categorías', vistaCategorias], proveedores: ['Proveedores', vistaProveedores] };
  render(
    ctx.contenido,
    html`<div class="page-head"><div><h1 class="page-titulo">Menú</h1><p class="page-sub">Catálogo de venta, categorías e impresoras, y proveedores</p></div></div>
      <div class="tabs" role="tablist">
        ${Object.entries(VISTAS).map(([id, [nombre]]) => html`<button class="tab" role="tab" data-tab="${id}" aria-selected="false">${nombre}</button>`)}
      </div>
      <div id="vista" style="display:flex;flex-direction:column;gap:16px" role="tabpanel"></div>`,
  );
  const vista = document.getElementById('vista');
  const tabs = ctx.contenido.querySelectorAll('[data-tab]');

  async function mostrar(id) {
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === id)));
    history.replaceState(null, '', `#${id}`);
    try {
      await VISTAS[id][1](vista);
    } catch (err) {
      toast(err.message, 'error');
    }
  }
  tabs.forEach((t) => t.addEventListener('click', () => mostrar(t.dataset.tab)));
  mostrar(VISTAS[location.hash.slice(1)] ? location.hash.slice(1) : 'productos');
  // Cada 30 s actualiza la pestaña abierta, conservando los filtros
  refrescoAutomatico(async () => {
    const id = ctx.contenido.querySelector('[data-tab][aria-selected="true"]')?.dataset.tab;
    if (id) await conservarCampos(vista, () => VISTAS[id][1](vista));
  }, 30000);
}
