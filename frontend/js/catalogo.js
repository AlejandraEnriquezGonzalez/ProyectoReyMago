import { api } from './api.js';
import { almacen, clp, crudo, html, render } from './ui.js';

const badgeDestino = (d) => html`<span class="badge ${d === 'Cocina' ? 'badge-cocina' : 'badge-barra'}">${d}</span>`;

/**
 * Catálogo de productos con carrito ("nuevo envío"), compartido por Pedido de mesa y Para llevar.
 * - Muestra stock disponible y bloquea agregar más de lo que hay.
 * - El carrito se conserva si se recarga la página (sessionStorage).
 * `alCambiar` se llama cada vez que cambia el carrito.
 */
export async function montarCatalogo({ buscador, categorias, productos, claveAlmacen, alCambiar = () => {} }) {
  let catalogo = [];
  let categoria = '';
  let busqueda = '';
  let habilitado = true;
  let carrito = almacen.leer(claveAlmacen, {});

  const guardar = () => {
    almacen.guardar(claveAlmacen, carrito);
    pintarProductos();
    alCambiar();
  };
  const restante = (p) => (p.stockDisponible === null ? Infinity : p.stockDisponible - (carrito[p.idProducto] ?? 0));

  function pintarCategorias() {
    const cats = [...new Set(catalogo.map((p) => p.categoria))];
    render(
      categorias,
      html`<button class="chip" data-cat="" aria-pressed="${String(categoria === '')}">Todas</button>
        ${cats.map((c) => html`<button class="chip" data-cat="${c}" aria-pressed="${String(categoria === c)}">${c}</button>`)}`,
    );
    categorias.querySelectorAll('[data-cat]').forEach((b) =>
      b.addEventListener('click', () => {
        categoria = b.dataset.cat;
        pintarCategorias();
        pintarProductos();
      }),
    );
  }

  function pintarProductos() {
    const texto = busqueda.toLowerCase();
    const lista = catalogo.filter((p) => (!categoria || p.categoria === categoria) && (!texto || p.nombre.toLowerCase().includes(texto)));
    render(
      productos,
      lista.length
        ? html`${lista.map((p) => {
            const r = restante(p);
            return html`<button class="prod" data-prod="${p.idProducto}" ${crudo(!habilitado || r <= 0 ? 'disabled' : '')}>
              <span class="prod-nombre">${p.nombre}</span>
              ${badgeDestino(p.impresoraDestino)}
              ${p.stockDisponible !== null ? html`<span class="prod-stock ${r <= 3 ? 'bajo' : ''}">${r > 0 ? `Quedan ${r}` : 'Sin stock'}</span>` : ''}
              <span class="prod-precio">${clp(p.precioVenta)}</span>
            </button>`;
          })}`
        : html`<div class="vacio" style="grid-column:1/-1">Sin productos.</div>`,
    );
    productos.querySelectorAll('[data-prod]').forEach((b) =>
      b.addEventListener('click', () => {
        const id = Number(b.dataset.prod);
        carrito[id] = (carrito[id] ?? 0) + 1;
        guardar();
      }),
    );
  }

  buscador.addEventListener('input', (e) => {
    busqueda = e.target.value.trim();
    pintarProductos();
  });

  const api_ = {
    /** Líneas del carrito con su producto, cantidad y subtotal. */
    lineas: () =>
      Object.entries(carrito)
        .map(([id, cantidad]) => ({ producto: catalogo.find((p) => p.idProducto === Number(id)), cantidad }))
        .filter((l) => l.producto && l.cantidad > 0)
        .map((l) => ({ ...l, subtotal: l.cantidad * l.producto.precioVenta })),
    total: () => api_.lineas().reduce((s, l) => s + l.subtotal, 0),
    puedeSumar: (p) => restante(p) > 0,
    sumar: (id) => {
      carrito[id] = (carrito[id] ?? 0) + 1;
      guardar();
    },
    restar: (id) => {
      if (--carrito[id] <= 0) delete carrito[id];
      guardar();
    },
    vaciar: () => {
      carrito = {};
      almacen.borrar(claveAlmacen);
      pintarProductos();
      alCambiar();
    },
    habilitar: (v) => {
      habilitado = v;
      pintarProductos();
    },
    async recargar() {
      catalogo = await api.get('/pedidos/catalogo');
      pintarCategorias();
      pintarProductos();
      alCambiar();
    },
  };
  await api_.recargar();
  return api_;
}

/** Renderiza las líneas del carrito con botones − / + en `cont`. */
export function pintarLineasCarrito(cont, cat) {
  const lineas = cat.lineas();
  render(
    cont,
    html`${lineas.map(
      (l) => html`<div class="carrito-linea">
        <span class="carrito-nombre">${l.producto.nombre}<br><span class="muted" style="font-size:11.5px">${clp(l.producto.precioVenta)} c/u · ${l.producto.impresoraDestino}</span></span>
        <span class="qty">
          <button type="button" data-menos="${l.producto.idProducto}" aria-label="Quitar uno de ${l.producto.nombre}">−</button>
          <span>${l.cantidad}</span>
          <button type="button" data-mas="${l.producto.idProducto}" aria-label="Agregar uno de ${l.producto.nombre}" ${crudo(cat.puedeSumar(l.producto) ? '' : 'disabled')}>+</button>
        </span>
      </div>`,
    )}`,
  );
  cont.querySelectorAll('[data-mas]').forEach((b) => b.addEventListener('click', () => cat.sumar(b.dataset.mas)));
  cont.querySelectorAll('[data-menos]').forEach((b) => b.addEventListener('click', () => cat.restar(b.dataset.menos)));
}
