import { AppDataSource } from '../../src/config/data-source';
import { InventarioLote, ProductoMenu, Proveedor } from '../../src/entities';
import { fechaLocalISO, sumarDias } from '../../src/utils/fechas';
import { ADMIN, sesion } from '../helpers/api';
import { cerrarBaseDeDatos, prepararBaseDeDatos } from '../helpers/db';

type Agente = Awaited<ReturnType<typeof sesion>>;
let admin: Agente;
let idCategoria: number;
let idProveedor: number;
const m = () => AppDataSource.manager;

beforeAll(async () => {
  await prepararBaseDeDatos();
  admin = await sesion(ADMIN.email, ADMIN.password);
  const cat = await admin
    .post('/api/categorias')
    .send({ nombreCategoria: 'Pizza', impresoraDestino: 'Cocina' });
  idCategoria = cat.body.idCategoria;
  idProveedor = (await m().findOneByOrFail(Proveedor, {})).idProveedor;
});
afterAll(cerrarBaseDeDatos);

const ingresoNuevo = (nombre: string, precio: number, costo: number) => ({
  productoNombre: nombre,
  productoIdCategoria: idCategoria,
  productoPrecioVenta: precio,
  productoStockMinimo: 5,
  nuevoProveedor: `Proveedor de ${nombre}`,
  cantidad: 50,
  costoUnitario: costo,
});

/** Producto que controla inventario con un lote por cada [costo, stock, vence]. */
async function producto(nombre: string, precio: number, lotes: [number, number, string | null][]) {
  const p = await m().save(ProductoMenu, {
    nombre,
    idCategoria,
    precioVenta: precio,
    controlaInventario: true,
    stockMinimo: 1,
  });
  for (const [i, [costoUnitario, stockActual, fechaVencimiento]] of lotes.entries()) {
    await m().save(InventarioLote, {
      idProducto: p.idProducto,
      idProveedor,
      cantidadInicial: Math.max(stockActual, 1),
      stockActual,
      costoUnitario,
      fechaIngreso: new Date(Date.now() - (lotes.length - i) * 86400000),
      fechaVencimiento,
    });
  }
  return p;
}

const precioDe = async (idProducto: number) =>
  (await m().findOneByOrFail(ProductoMenu, { idProducto })).precioVenta;
const cambiarPrecio = (idProducto: number, precioVenta: number, extra = {}) =>
  admin.put(`/api/productos/${idProducto}`).send({ precioVenta, ...extra });

describe('Alerta de precio de venta bajo el costo: ingreso de lotes', () => {
  it('alerta en el caso observado (compra $4.000, venta $3.000) y no guarda nada', async () => {
    const res = await admin.post('/api/inventario/lotes').send(ingresoNuevo('Peperoni', 3000, 4000));
    expect(res.status).toBe(409);
    expect(res.body.details).toMatchObject({ codigo: 'PRECIO_BAJO_COSTO', costo: 4000, precioMinimo: 4761 });
    expect(res.body.error).toContain('perderás $1.479 por unidad');
    expect(await m().countBy(ProductoMenu, { nombre: 'Peperoni' })).toBe(0);
    expect(await m().countBy(Proveedor, { nombreProveedor: 'Proveedor de Peperoni' })).toBe(0);
  });

  it('guarda si la persona acepta la alerta', async () => {
    const res = await admin
      .post('/api/inventario/lotes')
      .send({ ...ingresoNuevo('Peperoni', 3000, 4000), confirmarPrecioBajoCosto: true });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ costoUnitario: 4000, stockActual: 50 });
  });

  it('compara sin IVA: $4.760 todavía no supera un costo de $4.000 y $4.761 sí', async () => {
    const justo = await admin.post('/api/inventario/lotes').send(ingresoNuevo('Napolitana', 4760, 4000));
    expect(justo.status).toBe(409);
    expect(justo.body.error).toContain('no habrá ganancia');
    const ok = await admin.post('/api/inventario/lotes').send(ingresoNuevo('Napolitana', 4761, 4000));
    expect(ok.status).toBe(201);
  });

  it('alerta al reponer un producto existente a un costo que supera su precio', async () => {
    const p = await producto('Hawaiana', 5000, [[2000, 10, null]]);
    const lote = { idProducto: p.idProducto, idProveedor, cantidad: 5, costoUnitario: 4500 };
    expect((await admin.post('/api/inventario/lotes').send(lote)).status).toBe(409);
    expect(await m().countBy(InventarioLote, { idProducto: p.idProducto })).toBe(1);
  });
});

describe('Alerta de precio de venta bajo el costo: cambio de precio en el menú', () => {
  it('alerta, mantiene el precio anterior y guarda solo si se acepta', async () => {
    const p = await producto('Vegetariana', 8000, [[4000, 10, null]]);
    const res = await cambiarPrecio(p.idProducto, 3000);
    expect(res.status).toBe(409);
    expect(res.body.details.codigo).toBe('PRECIO_BAJO_COSTO');
    expect(await precioDe(p.idProducto)).toBe(8000);

    const aceptado = await cambiarPrecio(p.idProducto, 3000, { confirmarPrecioBajoCosto: true });
    expect(aceptado.status).toBe(200);
    expect(await precioDe(p.idProducto)).toBe(3000);
  });

  it('usa el costo más alto entre los lotes que se pueden vender', async () => {
    const hoy = fechaLocalISO();
    const p = await producto('Cuatro Quesos', 9000, [
      [6000, 10, sumarDias(hoy, -1)], // vencido: no cuenta
      [5000, 0, null], // agotado: no cuenta
      [3000, 4, null],
      [2000, 8, null],
    ]);
    const res = await cambiarPrecio(p.idProducto, 3500);
    expect(res.body.details.costo).toBe(3000);
  });

  it('sin stock vendible usa el costo del último lote', async () => {
    const p = await producto('Margarita', 9000, [
      [5000, 0, null],
      [3000, 0, null],
    ]);
    const res = await cambiarPrecio(p.idProducto, 3500);
    expect(res.body.details.costo).toBe(3000);
  });

  it('no alerta al editar otros datos ni en productos sin costo registrado', async () => {
    const bajo = await producto('Española', 3000, [[4000, 10, null]]);
    const mismoPrecio = await cambiarPrecio(bajo.idProducto, 3000, { nombre: 'Española Grande' });
    expect(mismoPrecio.status).toBe(200);

    const sinLotes = await producto('Fugazza', 9000, []);
    expect((await cambiarPrecio(sinLotes.idProducto, 100)).status).toBe(200);
  });

  it('una confirmación sin datos que cambiar no es una actualización válida', async () => {
    const p = await producto('Calabresa', 9000, []);
    const res = await admin.put(`/api/productos/${p.idProducto}`).send({ confirmarPrecioBajoCosto: true });
    expect(res.status).toBe(400);
  });
});
