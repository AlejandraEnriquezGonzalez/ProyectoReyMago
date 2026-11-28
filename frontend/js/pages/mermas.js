import { api } from '../api.js';
import { montarLayout } from '../layout.js';
import { tienePermiso } from '../sesion.js';
import { clp, comboBuscador, conCarga, html, leerFormulario, mostrarErroresFormulario, refrescoAutomatico, render, toast } from '../ui.js';

/** Registro de mermas: lo usa cualquier rol (queda trazado quién la registró). */
const ctx = await montarLayout({ activo: 'mermas', permiso: 'inventario:merma' });
const MOTIVOS = ['Llegó en mal estado', 'Se rompió', 'Venció', 'Error de preparación', 'Otro'];
const fechaHora = (f) => new Date(f).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' });

if (ctx) {
  const verTodo = tienePermiso(ctx.usuario, 'inventario:gestionar');
  const lotes = await api.get('/inventario/lotes?conStock=true');
  /** Opciones del buscador: un producto por fila con su stock total disponible (suma de sus lotes). */
  const opcionesProductos = () => {
    const porProducto = new Map();
    for (const l of lotes) {
      const p = porProducto.get(l.idProducto) ?? { valor: l.idProducto, nombre: l.producto, stock: 0 };
      p.stock += Number(l.stockActual) || 0;
      porProducto.set(l.idProducto, p);
    }
    return [...porProducto.values()]
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
      .map((p) => ({ ...p, detalle: `${p.stock} u. disponibles` }));
  };

  render(
    ctx.contenido,
    html`<div class="page-head"><div><h1 class="page-titulo">Mermas</h1><p class="page-sub">Productos que se rompieron, llegaron en mal estado, vencieron o se perdieron en preparación</p></div></div>
      <form class="card form" id="form-merma" style="max-width:640px" novalidate>
        <div class="form-fila">
          <div class="campo"><label for="producto">Producto</label><div id="combo-producto"></div></div>
          <div class="campo"><label for="lote">Lote</label><select class="input" id="lote" name="idLote" disabled><option value="">Primero elige el producto</option></select></div>
        </div>
        <div class="form-fila">
          <div class="campo"><label for="cantidad">Cantidad</label><input class="input" id="cantidad" name="cantidad" type="number" min="1" step="1" inputmode="numeric"></div>
          <div class="campo"><label for="motivo">Motivo</label>
            <select class="input" id="motivo" name="motivo">${MOTIVOS.map((m) => html`<option>${m}</option>`)}</select></div>
        </div>
        <div class="campo"><label for="obs">Observación <span class="muted" id="obs-req">(opcional)</span></label>
          <input class="input" id="obs" name="observacion" maxlength="200" placeholder="Ej.: se cayó una bandeja"></div>
        <div class="alerta alerta-error oculto form-error" role="alert"></div>
        <div><button class="btn btn-primario" type="submit">Registrar merma</button></div>
      </form>
      <h2 class="titulo" style="margin:8px 0 0;font-size:18px">${verTodo ? 'Últimas mermas' : 'Mis mermas registradas'}</h2>
      <div class="card" style="padding:6px"><div class="tabla-wrap" id="historial"></div></div>`,
  );

  const form = document.getElementById('form-merma');
  const selLote = document.getElementById('lote');
  function pintarLotes(id) {
    if (id == null) {
      selLote.disabled = true;
      render(selLote, html`<option value="">Primero elige el producto</option>`);
      return;
    }
    const deProducto = lotes.filter((l) => l.idProducto === id);
    selLote.disabled = !deProducto.length;
    render(
      selLote,
      deProducto.length
        ? html`${deProducto.map(
            (l) => html`<option value="${l.idLote}">Lote ${l.idLote} · ${l.stockActual} u. · ${l.fechaVencimiento ? `${l.vencido ? 'VENCIDO ' : 'vence '}${l.fechaVencimiento}` : 'sin vencimiento'}</option>`,
          )}`
        : html`<option value="">Sin lotes con stock</option>`,
    );
  }
  const combo = comboBuscador(document.getElementById('combo-producto'), {
    id: 'producto',
    opciones: opcionesProductos(),
    placeholder: 'Escribe o elige un producto…',
    alElegir: pintarLotes,
  });
  document.getElementById('motivo').addEventListener('change', (e) => {
    document.getElementById('obs-req').textContent = e.target.value === 'Otro' ? '(obligatoria)' : '(opcional)';
  });

  async function cargarHistorial() {
    const movs = await api.get('/inventario/movimientos?tipo=Merma&limite=50');
    render(
      document.getElementById('historial'),
      movs.length
        ? html`<table class="tabla">
            <thead><tr><th>Fecha</th><th>Producto</th><th>Lote</th><th class="num">Cantidad</th><th>Motivo</th><th>Observación</th><th>Registró</th>${verTodo ? html`<th class="num">Valor</th>` : ''}</tr></thead>
            <tbody>${movs.map(
              (mv) => html`<tr><td>${fechaHora(mv.fechaHora)}</td><td>${mv.producto}</td><td>${mv.idLote}</td><td class="num">${-mv.cantidad}</td>
                <td>${mv.motivo}</td><td>${mv.observacion ?? ''}</td><td>${mv.usuario}</td>${verTodo ? html`<td class="num">${clp(mv.valor)}</td>` : ''}</tr>`,
            )}</tbody></table>`
        : html`<div class="vacio">No hay mermas registradas.</div>`,
    );
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = leerFormulario(form);
    try {
      await conCarga(form.querySelector('[type=submit]'), () =>
        api.post('/inventario/mermas', {
          idLote: d.idLote ? Number(d.idLote) : undefined,
          cantidad: d.cantidad === '' ? undefined : Number(d.cantidad),
          motivo: d.motivo,
          observacion: d.observacion,
        }),
      );
      toast('Merma registrada');
      form.reset();
      combo.limpiar();
      document.getElementById('obs-req').textContent = '(opcional)';
      const nuevos = await api.get('/inventario/lotes?conStock=true');
      lotes.splice(0, lotes.length, ...nuevos);
      combo.setOpciones(opcionesProductos());
      cargarHistorial();
    } catch (err) {
      mostrarErroresFormulario(form, err);
    }
  });
  cargarHistorial();
  // Cada 30 s actualiza el historial (el formulario de registro no se toca)
  refrescoAutomatico(cargarHistorial, 30000);
}
