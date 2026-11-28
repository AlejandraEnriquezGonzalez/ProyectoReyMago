import { AppDataSource } from '../../src/config/data-source';
import {
  Categoria,
  InventarioLote,
  Mesa,
  MovimientoInventario,
  ProductoMenu,
  Proveedor,
} from '../../src/entities';
import { fechaLocalISO, sumarDias } from '../../src/utils/fechas';
import { ADMIN, sesion } from '../helpers/api';
import { cerrarBaseDeDatos, prepararBaseDeDatos } from '../helpers/db';
import { crearUsuarioPrueba } from '../helpers/usuarios';

type Agente = Awaited<ReturnType<typeof sesion>>;
let admin: Agente;
let jefe: Agente;
let garzon: Agente;
let cajero: Agente;
let empanada: ProductoMenu;
let cafe: ProductoMenu;
let idProveedor: number;
const m = () => AppDataSource.manager;
const hoy = () => fechaLocalISO();

beforeAll(async () => {
  await prepararBaseDeDatos();
  admin = await sesion(ADMIN.email, ADMIN.password);
  const j = await crearUsuarioPrueba('Jefe de Local');
  jefe = await sesion(j.email, j.password);
  const g = await crearUsuarioPrueba('Garzón');
  garzon = await sesion(g.email, g.password);
  const c = await crearUsuarioPrueba('Cajero');
  cajero = await sesion(c.email, c.password);
  const cat = await m().findOneByOrFail(Categoria, { nombreCategoria: 'Empanadas' });
  empanada = await m().save(ProductoMenu, {
    nombre: 'Empanada de Pino',
    idCategoria: cat.idCategoria,
    precioVenta: 2500,
    controlaInventario: true,
    stockMinimo: 8,
  });
  cafe = await m().save(ProductoMenu, { nombre: 'Café', idCategoria: cat.idCategoria, precioVenta: 1800 });
  idProveedor = (await m().findOneByOrFail(Proveedor, {})).idProveedor;
  await m().save(Mesa, { idMesa: 1, ubicacion: 'Salón', capacidadPersonas: 4 });
});
afterAll(cerrarBaseDeDatos);

describe('PR-09 / RF-09: ingreso de productos por lote', () => {
  it('registra el lote, su movimiento de ingreso y actualiza las existencias', async () => {
    const res = await jefe.post('/api/inventario/lotes').send({
      idProducto: empanada.idProducto,
      idProveedor,
      nroDocumentoCompra: 'F-1001',
      cantidad: 10,
      costoUnitario: 900,
      fechaVencimiento: sumarDias(hoy(), 5),
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ cantidadInicial: 10, stockActual: 10, nroDocumentoCompra: 'F-1001' });
    const mov = await m().findOneByOrFail(MovimientoInventario, { idLote: res.body.idLote });
    expect(mov).toMatchObject({ tipoMovimiento: 'Ingreso', cantidad: 10 });
    const stock = (await jefe.get('/api/inventario/stock')).body as {
      idProducto: number;
      stockVigente: number;
      porVencer: boolean;
    }[];
    expect(stock.find((p) => p.idProducto === empanada.idProducto)).toMatchObject({
      stockVigente: 10,
      porVencer: true,
    });
  });

  it('crea el proveedor si se escribe uno nuevo (o reutiliza el existente)', async () => {
    const r1 = await admin.post('/api/inventario/lotes').send({
      idProducto: empanada.idProducto,
      nuevoProveedor: 'Panadería Sur',
      cantidad: 5,
      costoUnitario: 950,
      fechaVencimiento: sumarDias(hoy(), 20),
    });
    const r2 = await admin.post('/api/inventario/lotes').send({
      idProducto: empanada.idProducto,
      nuevoProveedor: 'Panadería Sur',
      cantidad: 1,
      costoUnitario: 950,
    });
    expect(r1.body.idProveedor).toBe(r2.body.idProveedor);
  });

  it('valida producto inventariable, cantidades, vencimiento y permisos', async () => {
    expect(
      (
        await admin
          .post('/api/inventario/lotes')
          .send({ idProducto: cafe.idProducto, idProveedor, cantidad: 5, costoUnitario: 1 })
      ).status,
    ).toBe(409);
    expect(
      (
        await admin
          .post('/api/inventario/lotes')
          .send({ idProducto: empanada.idProducto, idProveedor, cantidad: 0, costoUnitario: 1 })
      ).status,
    ).toBe(400);
    expect(
      (
        await admin.post('/api/inventario/lotes').send({
          idProducto: empanada.idProducto,
          idProveedor,
          cantidad: 1,
          costoUnitario: 1,
          fechaVencimiento: sumarDias(hoy(), -1),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await admin
          .post('/api/inventario/lotes')
          .send({ idProducto: empanada.idProducto, cantidad: 1, costoUnitario: 1 })
      ).status,
    ).toBe(400);
    expect(
      (
        await garzon
          .post('/api/inventario/lotes')
          .send({ idProducto: empanada.idProducto, idProveedor, cantidad: 1, costoUnitario: 1 })
      ).status,
    ).toBe(403);
  });
});

describe('Producto nuevo al ingresar mercadería (Admin y Jefe)', () => {
  let idCategoria: number;
  beforeAll(async () => {
    idCategoria = (await m().findOneByOrFail(Categoria, { nombreCategoria: 'Bebidas y Jugos' })).idCategoria;
  });

  it('el Jefe crea el producto (controla inventario y disponible) y su primer lote en un solo paso', async () => {
    const res = await jefe.post('/api/inventario/lotes').send({
      productoNombre: 'Jugo en caja 200ml',
      productoIdCategoria: idCategoria,
      productoPrecioVenta: 1200,
      productoStockMinimo: 6,
      idProveedor,
      cantidad: 24,
      costoUnitario: 450,
      fechaVencimiento: sumarDias(hoy(), 90),
    });
    expect(res.status).toBe(201);
    const producto = await m().findOneByOrFail(ProductoMenu, { nombre: 'Jugo en caja 200ml' });
    expect(producto).toMatchObject({
      controlaInventario: true,
      disponibilidad: true,
      stockMinimo: 6,
      precioVenta: 1200,
    });
    expect(res.body).toMatchObject({ idProducto: producto.idProducto, stockActual: 24 });
    const catalogo = (await garzon.get('/api/pedidos/catalogo')).body as {
      nombre: string;
      stockDisponible: number;
    }[];
    expect(catalogo.find((p) => p.nombre === 'Jugo en caja 200ml')?.stockDisponible).toBe(24);
  });

  it('si el nombre ya existe no crea nada (ni producto ni lote) y avisa en el campo', async () => {
    const lotesAntes = await m().count(InventarioLote);
    const res = await jefe.post('/api/inventario/lotes').send({
      productoNombre: 'JUGO EN CAJA 200ML',
      productoIdCategoria: idCategoria,
      productoPrecioVenta: 1200,
      productoStockMinimo: 6,
      idProveedor,
      cantidad: 1,
      costoUnitario: 450,
    });
    expect(res.status).toBe(409);
    expect(res.body.details.productoNombre).toBeDefined();
    expect(await m().count(InventarioLote)).toBe(lotesAntes);
  });

  it('exige los datos del producto nuevo cuando no se elige uno existente', async () => {
    const res = await jefe
      .post('/api/inventario/lotes')
      .send({ idProveedor, cantidad: 1, costoUnitario: 1, productoNombre: 'Algo' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.details)).toEqual(
      expect.arrayContaining(['productoIdCategoria', 'productoPrecioVenta', 'productoStockMinimo']),
    );
    expect(
      (
        await garzon.post('/api/inventario/lotes').send({
          productoNombre: 'X',
          productoIdCategoria: idCategoria,
          productoPrecioVenta: 1,
          productoStockMinimo: 0,
          idProveedor,
          cantidad: 1,
          costoUnitario: 1,
        })
      ).status,
    ).toBe(403);
  });
});

describe('Producto sin control de inventario desde Inventario', () => {
  it('el Jefe crea un producto que no controla inventario (sin lote) y queda disponible', async () => {
    const idCategoria = (await m().findOneByOrFail(Categoria, { nombreCategoria: 'Bebidas y Jugos' }))
      .idCategoria;
    const res = await jefe
      .post('/api/inventario/productos')
      .send({ nombre: 'Jugo de frambuesa', idCategoria, precioVenta: 2600, controlaInventario: false });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ controlaInventario: false, stockMinimo: null, disponibilidad: true });
    const catalogo = (await garzon.get('/api/pedidos/catalogo')).body as {
      nombre: string;
      stockDisponible: number | null;
    }[];
    expect(catalogo.find((p) => p.nombre === 'Jugo de frambuesa')?.stockDisponible).toBeNull();
    expect(await m().countBy(InventarioLote, { idProducto: res.body.idProducto })).toBe(0);
    const dup = await jefe
      .post('/api/inventario/productos')
      .send({ nombre: 'JUGO DE FRAMBUESA', idCategoria, precioVenta: 2600 });
    expect(dup.status).toBe(409);
    expect(dup.body.details.nombre).toBeDefined();
  });

  it('el garzón no crea productos y el Jefe sigue sin poder editarlos desde Menú', async () => {
    const idCategoria = (await m().findOneByOrFail(Categoria, { nombreCategoria: 'Bebidas y Jugos' }))
      .idCategoria;
    expect(
      (await garzon.post('/api/inventario/productos').send({ nombre: 'X', idCategoria, precioVenta: 1 }))
        .status,
    ).toBe(403);
    expect((await jefe.put(`/api/productos/${empanada.idProducto}`).send({ precioVenta: 1 })).status).toBe(
      403,
    );
  });
});

describe('PR-11 / RF-11: mermas y trazabilidad de movimientos', () => {
  let idLote: number;
  beforeAll(async () => {
    idLote = (await m().findOneByOrFail(InventarioLote, { nroDocumentoCompra: 'F-1001' })).idLote;
  });

  it('cualquier rol registra una merma con motivo; descuenta del lote y queda trazada', async () => {
    const res = await garzon
      .post('/api/inventario/mermas')
      .send({ idLote, cantidad: 2, motivo: 'Se rompió' });
    expect(res.status).toBe(201);
    expect(res.body.stockActual).toBe(8);
    const movs = (await jefe.get(`/api/inventario/movimientos?lote=${idLote}`)).body as {
      tipoMovimiento: string;
      cantidad: number;
      motivo: string;
      usuario: string;
      valor: number;
    }[];
    expect(movs[0]).toMatchObject({
      tipoMovimiento: 'Merma',
      cantidad: -2,
      motivo: 'Se rompió',
      usuario: 'Garzón de prueba',
      valor: 1800,
    });
    expect(movs.map((x) => x.tipoMovimiento)).toEqual(['Merma', 'Ingreso']);
  });

  it('exige descripción si el motivo es Otro y no permite mermar más que el stock del lote', async () => {
    expect(
      (await cajero.post('/api/inventario/mermas').send({ idLote, cantidad: 1, motivo: 'Otro' })).status,
    ).toBe(400);
    expect(
      (await cajero.post('/api/inventario/mermas').send({ idLote, cantidad: 1, motivo: 'Lo perdí' })).status,
    ).toBe(400);
    const res = await cajero.post('/api/inventario/mermas').send({ idLote, cantidad: 99, motivo: 'Venció' });
    expect(res.status).toBe(409);
  });

  it('el garzón solo ve sus propias mermas; el jefe ve todo el historial con filtros', async () => {
    await cajero.post('/api/inventario/mermas').send({ idLote, cantidad: 1, motivo: 'Error de preparación' });
    const delGarzon = (await garzon.get('/api/inventario/movimientos')).body as { usuario: string }[];
    expect(delGarzon.every((x) => x.usuario === 'Garzón de prueba')).toBe(true);
    const ingresos = (await jefe.get('/api/inventario/movimientos?tipo=Ingreso')).body as {
      tipoMovimiento: string;
    }[];
    expect(ingresos.length).toBeGreaterThan(0);
    expect(ingresos.every((x) => x.tipoMovimiento === 'Ingreso')).toBe(true);
    expect((await garzon.get('/api/inventario/stock')).status).toBe(403);
  });
});

describe('PR-15 / RF-15: conteo físico y conciliación', () => {
  let idLote: number;
  beforeAll(async () => {
    idLote = (await m().findOneByOrFail(InventarioLote, { nroDocumentoCompra: 'F-1001' })).idLote; // stock 7 de 10
  });

  it('registra el conteo, muestra la diferencia y NO ajusta hasta confirmar', async () => {
    const res = await jefe.post('/api/inventario/conteos').send({ idLote, cantidadContada: 5 });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      stockSistema: 7,
      cantidadContada: 5,
      diferencia: -2,
      estado: 'Pendiente',
    });
    expect((await m().findOneByOrFail(InventarioLote, { idLote })).stockActual).toBe(7);
  });

  it('el ajuste requiere motivo y queda trazado como movimiento de Ajuste', async () => {
    const [pendiente] = (await jefe.get('/api/inventario/conteos?estado=Pendiente')).body;
    expect((await jefe.post(`/api/inventario/conteos/${pendiente.idConteo}/confirmar`).send({})).status).toBe(
      400,
    );
    const res = await jefe
      .post(`/api/inventario/conteos/${pendiente.idConteo}/confirmar`)
      .send({ motivo: 'Faltante detectado en bodega' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ aplicado: -2, excedente: 0, conteo: { estado: 'Ajustado' } });
    expect((await m().findOneByOrFail(InventarioLote, { idLote })).stockActual).toBe(5);
    const ajuste = await m().findOneByOrFail(MovimientoInventario, {
      idMovimiento: res.body.conteo.idMovimientoAjuste,
    });
    expect(ajuste).toMatchObject({
      tipoMovimiento: 'Ajuste',
      cantidad: -2,
      motivo: 'Faltante detectado en bodega',
    });
    expect(
      (
        await jefe
          .post(`/api/inventario/conteos/${pendiente.idConteo}/confirmar`)
          .send({ motivo: 'otra vez' })
      ).status,
    ).toBe(409);
  });

  it('un sobrante se ajusta solo hasta la cantidad inicial e informa el excedente', async () => {
    const c = (await admin.post('/api/inventario/conteos').send({ idLote, cantidadContada: 13 })).body; // sistema 5, inicial 10
    const res = await admin
      .post(`/api/inventario/conteos/${c.idConteo}/confirmar`)
      .send({ motivo: 'Sobrante' });
    expect(res.body).toMatchObject({ aplicado: 5, excedente: 3 });
    expect((await m().findOneByOrFail(InventarioLote, { idLote })).stockActual).toBe(10);
  });

  it('sin diferencia queda cerrado; un conteo pendiente se puede descartar; el garzón no cuenta', async () => {
    expect(
      (await jefe.post('/api/inventario/conteos').send({ idLote, cantidadContada: 10 })).body.estado,
    ).toBe('Sin Diferencia');
    const c = (await jefe.post('/api/inventario/conteos').send({ idLote, cantidadContada: 9 })).body;
    expect((await jefe.post(`/api/inventario/conteos/${c.idConteo}/descartar`)).body.estado).toBe(
      'Descartado',
    );
    expect((await m().findOneByOrFail(InventarioLote, { idLote })).stockActual).toBe(10);
    expect((await garzon.post('/api/inventario/conteos').send({ idLote, cantidadContada: 1 })).status).toBe(
      403,
    );
  });

  it('PR-NF09: el stock de cada lote coincide con su cantidad inicial más sus movimientos', async () => {
    const filas = await AppDataSource.query(
      `SELECT l.id_lote, l.stock_actual, COALESCE(SUM(m.cantidad), 0) AS suma
         FROM inventario_lote l LEFT JOIN movimiento_inventario m ON m.id_lote = l.id_lote
        WHERE l.nro_documento_compra IS NOT NULL OR l.id_proveedor IS NOT NULL
        GROUP BY l.id_lote HAVING COUNT(m.id_movimiento) > 0`,
    );
    for (const f of filas) expect(Number(f.stock_actual)).toBe(Number(f.suma));
  });
});

describe('Alertas y regularización de faltantes', () => {
  it('alerta stock bajo, lotes por vencer (≤10 días) y vencidos con stock', async () => {
    await m().save(InventarioLote, {
      idProducto: empanada.idProducto,
      idProveedor,
      cantidadInicial: 4,
      stockActual: 4,
      costoUnitario: 900,
      fechaIngreso: new Date(Date.now() - 10 * 86400000),
      fechaVencimiento: sumarDias(hoy(), -2),
    });
    const a = (await jefe.get('/api/inventario/alertas')).body;
    expect(a.porVencer.map((l: { nroDocumentoCompra: string }) => l.nroDocumentoCompra)).toContain('F-1001');
    expect(a.vencidos).toHaveLength(1);
    expect(a.vencidos[0]).toMatchObject({ stockActual: 4, vencido: true });
  });

  it('PR-NF09: un faltante al cobrar aparece y se regulariza desde un lote (incluso vencido) sin duplicar movimientos', async () => {
    // Deja solo 1 unidad no vencida para provocar faltante al cobrar 3.
    const lotes = await m().find(InventarioLote, { where: { idProducto: empanada.idProducto } });
    for (const l of lotes)
      if (!l.fechaVencimiento || l.fechaVencimiento >= hoy())
        await m().update(InventarioLote, l.idLote, { stockActual: 0 });
    const conStock = lotes.find((l) => l.nroDocumentoCompra === 'F-1001')!;
    await m().update(InventarioLote, conStock.idLote, { stockActual: 3 });
    const p = (await garzon.post('/api/mesas/1/abrir').send({ cantidadComensales: 2 })).body;
    const det = (
      await garzon
        .post(`/api/pedidos/${p.idPedido}/comandas`)
        .send({ items: [{ idProducto: empanada.idProducto, cantidad: 3 }] })
    ).body;
    await garzon.patch(`/api/comandas/${det.comandas[0].idComanda}/entregar`);
    await m().update(InventarioLote, conStock.idLote, { stockActual: 1 });
    await cajero.post('/api/caja/abrir').send({ turno: 'Tarde', saldoInicial: 0 });
    const cobro = (
      await cajero
        .post(`/api/ventas/pedido/${p.idPedido}/cobrar`)
        .send({ propina: 0, pagos: [{ metodoPago: 'Efectivo', monto: 7500 }] })
    ).body;
    expect(cobro.faltantes[0].cantidad).toBe(2);

    const [f] = (await jefe.get('/api/inventario/faltantes')).body;
    expect(f).toMatchObject({ producto: 'Empanada de Pino', vendido: 3, descontado: 1, pendiente: 2 });
    const vencido = (await jefe.get('/api/inventario/alertas')).body.vencidos[0];

    expect(
      (
        await jefe
          .post('/api/inventario/faltantes/regularizar')
          .send({ idDetallePedido: f.idDetallePedido, idLote: vencido.idLote, cantidad: 3 })
      ).status,
    ).toBe(400);
    const r = await jefe
      .post('/api/inventario/faltantes/regularizar')
      .send({ idDetallePedido: f.idDetallePedido, idLote: vencido.idLote, cantidad: 2 });
    expect(r.body.pendiente).toBe(0);
    expect((await jefe.get('/api/inventario/faltantes')).body).toEqual([]);
    expect((await m().findOneByOrFail(InventarioLote, { idLote: vencido.idLote })).stockActual).toBe(2);
    const ventas = await m().find(MovimientoInventario, { where: { idDetallePedido: f.idDetallePedido } });
    expect(ventas.reduce((s, x) => s + x.cantidad, 0)).toBe(-3);
  });
});
