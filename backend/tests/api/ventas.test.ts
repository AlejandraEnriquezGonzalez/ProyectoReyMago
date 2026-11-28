import { AppDataSource } from '../../src/config/data-source';
import {
  Categoria,
  InventarioLote,
  Mesa,
  MovimientoInventario,
  ProductoMenu,
  Proveedor,
  TrabajoImpresion,
  Venta,
} from '../../src/entities';
import { fechaLocalISO, sumarDias } from '../../src/utils/fechas';
import { ADMIN, sesion } from '../helpers/api';
import { cerrarBaseDeDatos, prepararBaseDeDatos } from '../helpers/db';
import { crearUsuarioPrueba } from '../helpers/usuarios';

type Agente = Awaited<ReturnType<typeof sesion>>;
let admin: Agente;
let cajero: Agente;
let garzon: Agente;
let garzon2: Agente;
let empanada: ProductoMenu;
let cafe: ProductoMenu;
let bebida: ProductoMenu;
const lotes: Record<string, number> = {};

const m = () => AppDataSource.manager;
const hoy = () => fechaLocalISO();

beforeAll(async () => {
  await prepararBaseDeDatos();
  admin = await sesion(ADMIN.email, ADMIN.password);
  const c = await crearUsuarioPrueba('Cajero');
  cajero = await sesion(c.email, c.password);
  const g = await crearUsuarioPrueba('Garzón');
  garzon = await sesion(g.email, g.password);
  const g2 = await crearUsuarioPrueba('Garzón');
  garzon2 = await sesion(g2.email, g2.password);

  const cocina = await m().findOneByOrFail(Categoria, { nombreCategoria: 'Empanadas' });
  const barra = await m().findOneByOrFail(Categoria, { nombreCategoria: 'Bebidas y Jugos' });
  const prov = await m().findOneByOrFail(Proveedor, {});
  empanada = await m().save(ProductoMenu, {
    nombre: 'Empanada de Pino',
    idCategoria: cocina.idCategoria,
    precioVenta: 2500,
    controlaInventario: true,
    stockMinimo: 1,
  });
  bebida = await m().save(ProductoMenu, {
    nombre: 'Coca-Cola',
    idCategoria: barra.idCategoria,
    precioVenta: 1500,
    controlaInventario: true,
    stockMinimo: 1,
  });
  cafe = await m().save(ProductoMenu, { nombre: 'Café', idCategoria: barra.idCategoria, precioVenta: 1800 });

  const lote = async (
    clave: string,
    idProducto: number,
    cantidad: number,
    vence: string | null,
    diasIngreso: number,
  ) => {
    const l = await m().save(InventarioLote, {
      idProducto,
      idProveedor: prov.idProveedor,
      cantidadInicial: cantidad,
      stockActual: cantidad,
      costoUnitario: 900,
      fechaIngreso: new Date(Date.now() - diasIngreso * 86400000),
      fechaVencimiento: vence,
    });
    lotes[clave] = l.idLote;
  };
  // FEFO de empanadas: el que vence antes primero; empate → el registrado antes; vencido excluido.
  await lote('venceEn10', empanada.idProducto, 10, sumarDias(hoy(), 10), 5);
  await lote('venceEn3_a', empanada.idProducto, 2, sumarDias(hoy(), 3), 4);
  await lote('venceEn3_b', empanada.idProducto, 3, sumarDias(hoy(), 3), 2);
  await lote('vencido', empanada.idProducto, 50, sumarDias(hoy(), -1), 9);
  // Bebidas: un lote que no vence va al final.
  await lote('bebidaSinVenc', bebida.idProducto, 10, null, 9);
  await lote('bebida30', bebida.idProducto, 2, sumarDias(hoy(), 30), 1);

  for (const idMesa of [1, 2, 3, 4])
    await m().save(Mesa, { idMesa, ubicacion: 'Salón', capacidadPersonas: 4 });
});
afterAll(cerrarBaseDeDatos);

async function mesaConPedido(
  agente: Agente,
  idMesa: number,
  items: { idProducto: number; cantidad: number }[],
  entregar = true,
) {
  const p = (await agente.post(`/api/mesas/${idMesa}/abrir`).send({ cantidadComensales: 2 })).body;
  const det = (await agente.post(`/api/pedidos/${p.idPedido}/comandas`).send({ items })).body;
  if (entregar) for (const c of det.comandas) await agente.patch(`/api/comandas/${c.idComanda}/entregar`);
  return det;
}

const stock = async (clave: string) =>
  (await m().findOneByOrFail(InventarioLote, { idLote: lotes[clave] })).stockActual;

describe('Precondiciones del cobro', () => {
  let idPedido: number;
  beforeAll(async () => {
    idPedido = (await mesaConPedido(garzon, 1, [{ idProducto: cafe.idProducto, cantidad: 1 }], false))
      .idPedido;
  });

  it('sin caja abierta no se puede cobrar', async () => {
    const res = await cajero
      .post(`/api/ventas/pedido/${idPedido}/cobrar`)
      .send({ propina: 0, pagos: [{ metodoPago: 'Efectivo', monto: 1800 }] });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/No hay caja abierta/);
    await cajero.post('/api/caja/abrir').send({ turno: 'Tarde', saldoInicial: 20000 });
  });

  it('no se cobra con comandas sin entregar', async () => {
    const res = await cajero
      .post(`/api/ventas/pedido/${idPedido}/cobrar`)
      .send({ propina: 0, pagos: [{ metodoPago: 'Efectivo', monto: 1800 }] });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/sin marcar como entregadas/);
  });

  it('los pagos deben sumar exactamente consumo + propina', async () => {
    const det = (await garzon.get(`/api/pedidos/${idPedido}`)).body;
    await garzon.patch(`/api/comandas/${det.comandas[0].idComanda}/entregar`);
    const res = await cajero
      .post(`/api/ventas/pedido/${idPedido}/cobrar`)
      .send({ propina: 180, pagos: [{ metodoPago: 'Efectivo', monto: 1800 }] });
    expect(res.status).toBe(400);
    expect(res.body.details.pagos[0]).toMatch(/\$1\.980/);
  });

  it('un garzón solo cobra las mesas que él abrió', async () => {
    const res = await garzon2
      .post(`/api/ventas/pedido/${idPedido}/cobrar`)
      .send({ propina: 0, pagos: [{ metodoPago: 'Efectivo', monto: 1800 }] });
    expect(res.status).toBe(403);
    const ok = await garzon
      .post(`/api/ventas/pedido/${idPedido}/cobrar`)
      .send({ propina: 0, pagos: [{ metodoPago: 'Efectivo', monto: 1800 }] });
    expect(ok.status).toBe(201);
  });
});

describe('PR-06 / PR-07 / PR-08 / PR-10: cobro, comprobante y FEFO', () => {
  let res: {
    status: number;
    body: {
      comprobante: Record<string, unknown> & { idVenta: number; idPedido: number };
      faltantes: unknown[];
    };
  };

  beforeAll(async () => {
    const det = await mesaConPedido(garzon, 2, [
      { idProducto: empanada.idProducto, cantidad: 6 },
      { idProducto: bebida.idProducto, cantidad: 3 },
      { idProducto: cafe.idProducto, cantidad: 1 },
    ]);
    // consumo: 6×2500 + 3×1500 + 1800 = 21.300 ; propina 10% = 2.130 ; total 23.430
    res = await cajero.post(`/api/ventas/pedido/${det.idPedido}/cobrar`).send({
      propina: 2130,
      pagos: [
        { metodoPago: 'Débito', monto: 20000 },
        { metodoPago: 'Efectivo', monto: 3430 },
      ],
    });
  });

  it('PR-06: registra la venta con IVA desglosado sin duplicarlo, propina y pago mixto, y libera la mesa', async () => {
    expect(res.status).toBe(201);
    expect(res.body.comprobante).toMatchObject({
      neto: 17899,
      iva: 3401,
      total: 21300,
      propina: 2130,
      totalPagado: 23430,
      mesa: 2,
      pagos: [
        { metodoPago: 'Débito', monto: 20000 },
        { metodoPago: 'Efectivo', monto: 3430 },
      ],
    });
    const mesa = await m().findOneByOrFail(Mesa, { idMesa: 2 });
    expect(mesa).toMatchObject({ estado: 'Disponible', idUsuario: null });
    const pedido = (await cajero.get(`/api/pedidos/${res.body.comprobante.idPedido}`)).body;
    expect(pedido.estadoPedido).toBe('Pagado');
    expect(pedido.fechaHoraCierre).not.toBeNull();
  });

  it('PR-07: el comprobante incluye venta, fecha, productos, cantidades, precios, total, medio de pago y propina, y se imprime en Barra/Caja', async () => {
    const c = (await cajero.get(`/api/ventas/${res.body.comprobante.idVenta}`)).body;
    expect(c.items).toEqual([
      { cantidad: 6, producto: 'Empanada de Pino', precioUnitario: 2500, subtotal: 15000 },
      { cantidad: 3, producto: 'Coca-Cola', precioUnitario: 1500, subtotal: 4500 },
      { cantidad: 1, producto: 'Café', precioUnitario: 1800, subtotal: 1800 },
    ]);
    expect(c.fechaHoraPago).toBeDefined();
    const t = await m().findOneByOrFail(TrabajoImpresion, { idVenta: c.idVenta });
    expect(t).toMatchObject({ tipo: 'Comprobante', destino: 'Barra', idComanda: null });
    expect(t.contenido).toMatchObject({ totalPagado: 23430, reimpresion: false });
  });

  it('PR-08: descuenta primero el lote que vence antes; en empate el registrado primero; excluye vencidos', async () => {
    // 6 empanadas: lote 3a (2) → lote 3b (3) → lote 10 días (1). El vencido no se toca.
    expect(await stock('venceEn3_a')).toBe(0);
    expect(await stock('venceEn3_b')).toBe(0);
    expect(await stock('venceEn10')).toBe(9);
    expect(await stock('vencido')).toBe(50);
    // 3 bebidas: primero el lote con vencimiento (2) y luego el que no vence (1).
    expect(await stock('bebida30')).toBe(0);
    expect(await stock('bebidaSinVenc')).toBe(9);
  });

  it('PR-10 / RF-11: registra un movimiento de venta por lote usado, con usuario y línea de pedido', async () => {
    const movs = await m().find(MovimientoInventario, {
      where: { tipoMovimiento: 'Venta' },
      order: { idMovimiento: 'ASC' },
    });
    const empanadas = movs.filter((x) =>
      [lotes.venceEn3_a, lotes.venceEn3_b, lotes.venceEn10].includes(x.idLote),
    );
    expect(empanadas.map((x) => [x.idLote, x.cantidad])).toEqual([
      [lotes.venceEn3_a, -2],
      [lotes.venceEn3_b, -3],
      [lotes.venceEn10, -1],
    ]);
    expect(empanadas.every((x) => x.idDetallePedido && x.idUsuario && x.motivo === 'Venta')).toBe(true);
    expect(res.body.faltantes).toEqual([]);
  });

  it('PR-NF03 / RNF-03: un pedido no se puede cobrar dos veces; reimprimir no crea otra venta', async () => {
    const otra = await cajero
      .post(`/api/ventas/pedido/${res.body.comprobante.idPedido}/cobrar`)
      .send({ propina: 0, pagos: [{ metodoPago: 'Efectivo', monto: 21300 }] });
    expect(otra.status).toBe(409);
    const antes = await m().count(Venta);
    const r = await cajero.post(`/api/ventas/${res.body.comprobante.idVenta}/reimprimir`);
    expect(r.status).toBe(201);
    expect(await m().count(Venta)).toBe(antes);
    const copia = await m().findOneByOrFail(TrabajoImpresion, { idTrabajo: r.body.idTrabajo });
    expect(copia.contenido).toMatchObject({ reimpresion: true, idVenta: res.body.comprobante.idVenta });
  });

  it('las ventas aparecen en el resumen de la caja por medio de pago', async () => {
    const caja = (await cajero.get('/api/caja/actual')).body;
    expect(caja.totales).toMatchObject({
      ventasDebito: 20000,
      ventasEfectivo: 1800 + 3430,
      propinas: 2130,
      cantidadVentas: 2,
    });
    const lista = (await cajero.get(`/api/ventas/caja/${caja.idCaja}`)).body;
    expect(lista[0]).toMatchObject({ totalPagado: 23430, metodos: 'Débito, Efectivo', idMesa: 2 });
  });
});

describe('Faltante de stock al cobrar (decisión del usuario)', () => {
  it('cobra igual, descuenta lo disponible sin dejar negativos e informa el faltante', async () => {
    const det = await mesaConPedido(garzon, 3, [{ idProducto: empanada.idProducto, cantidad: 4 }]);
    // Simula que el stock bajó después de pedir (p. ej., un lote venció a medianoche).
    await m().update(InventarioLote, lotes.venceEn10, { stockActual: 1 });
    const res = await cajero
      .post(`/api/ventas/pedido/${det.idPedido}/cobrar`)
      .send({ propina: 0, pagos: [{ metodoPago: 'Efectivo', monto: 10000 }] });
    expect(res.status).toBe(201);
    expect(res.body.faltantes).toEqual([
      expect.objectContaining({ producto: 'Empanada de Pino', cantidad: 3 }),
    ]);
    expect(await stock('venceEn10')).toBe(0);
    expect(await stock('vencido')).toBe(50);
  });
});

describe('PR-18 / RF-18: pedido para llevar (se paga al emitir)', () => {
  it('crea el pedido, imprime sus comandas, registra la venta y descuenta stock en un solo paso', async () => {
    await m().update(InventarioLote, lotes.bebidaSinVenc, { stockActual: 9 });
    const res = await cajero.post('/api/ventas/para-llevar').send({
      items: [
        { idProducto: bebida.idProducto, cantidad: 2 },
        { idProducto: cafe.idProducto, cantidad: 1 },
      ],
      observacion: 'Para llevar sin bombilla',
      propina: 0,
      pagos: [{ metodoPago: 'Crédito', monto: 4800 }],
    });
    expect(res.status).toBe(201);
    expect(res.body.comprobante).toMatchObject({
      tipoPedido: 'Para Llevar',
      mesa: null,
      vinculadoCaja: true,
      totalPagado: 4800,
    });
    const pedido = (await cajero.get(`/api/pedidos/${res.body.comprobante.idPedido}`)).body;
    expect(pedido.estadoPedido).toBe('Pagado');
    expect(pedido.comandas).toHaveLength(1);
    expect(pedido.comandas[0]).toMatchObject({
      destino: 'Barra',
      estadoPreparacion: 'En Preparación',
      observacion: 'Para llevar sin bombilla',
    });
    expect(await stock('bebidaSinVenc')).toBe(7);
    const pendientes = (await cajero.get('/api/comandas?estado=En%20Preparaci%C3%B3n')).body as {
      pedido: { tipoPedido: string };
    }[];
    expect(pendientes.some((c) => c.pedido.tipoPedido === 'Para Llevar')).toBe(true);
  });

  it('si no hay stock suficiente no registra nada (ni pedido ni venta)', async () => {
    const ventasAntes = await m().count(Venta);
    const res = await cajero.post('/api/ventas/para-llevar').send({
      items: [{ idProducto: bebida.idProducto, cantidad: 99 }],
      propina: 0,
      pagos: [{ metodoPago: 'Efectivo', monto: 148500 }],
    });
    expect(res.status).toBe(409);
    expect(await m().count(Venta)).toBe(ventasAntes);
  });

  it('el garzón no toma pedidos para llevar', async () => {
    const res = await garzon.post('/api/ventas/para-llevar').send({
      items: [{ idProducto: cafe.idProducto, cantidad: 1 }],
      propina: 0,
      pagos: [{ metodoPago: 'Efectivo', monto: 1800 }],
    });
    expect(res.status).toBe(403);
  });

  it('la caja no permite abrir una segunda mientras se cobra y el admin también cobra mesas de Caja', async () => {
    const p = (await admin.post('/api/mesas/4/abrir').send({ cantidadComensales: 1 })).body;
    await admin
      .post(`/api/pedidos/${p.idPedido}/comandas`)
      .send({ items: [{ idProducto: cafe.idProducto, cantidad: 1 }] });
    const det = (await admin.get(`/api/pedidos/${p.idPedido}`)).body;
    await admin.patch(`/api/comandas/${det.comandas[0].idComanda}/entregar`);
    expect(
      (
        await garzon
          .post(`/api/ventas/pedido/${p.idPedido}/cobrar`)
          .send({ propina: 0, pagos: [{ metodoPago: 'Efectivo', monto: 1800 }] })
      ).body.error,
    ).toMatch(/Solo Caja/);
    const res = await admin
      .post(`/api/ventas/pedido/${p.idPedido}/cobrar`)
      .send({ propina: 0, pagos: [{ metodoPago: 'Efectivo', monto: 1800 }] });
    expect(res.status).toBe(201);
  });
});
