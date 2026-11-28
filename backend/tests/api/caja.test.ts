import { AppDataSource } from '../../src/config/data-source';
import { Mesa, Pago, Pedido, Venta, type MetodoPago } from '../../src/entities';
import { turnoSugerido } from '../../src/modules/caja/caja.service';
import { ADMIN, sesion } from '../helpers/api';
import { cerrarBaseDeDatos, prepararBaseDeDatos } from '../helpers/db';
import { crearUsuarioPrueba } from '../helpers/usuarios';

type Agente = Awaited<ReturnType<typeof sesion>>;
let cajero1: Agente;
let cajero2: Agente;
let garzon: Agente;
let admin: Agente;
let idGarzon: number;
let correlativo = 100;

beforeAll(async () => {
  await prepararBaseDeDatos();
  const c1 = await crearUsuarioPrueba('Cajero');
  cajero1 = await sesion(c1.email, c1.password);
  const c2 = await crearUsuarioPrueba('Cajero');
  cajero2 = await sesion(c2.email, c2.password);
  const g = await crearUsuarioPrueba('Garzón');
  idGarzon = g.idUsuario;
  garzon = await sesion(g.email, g.password);
  admin = await sesion(ADMIN.email, ADMIN.password);
  await AppDataSource.getRepository(Mesa).save({ idMesa: 1, ubicacion: 'Salón', capacidadPersonas: 4 });
});
afterAll(cerrarBaseDeDatos);

/** Simula una venta cobrada en la caja indicada (el cobro real se implementa en la Fase 8). */
async function ventaPagada(idCaja: number, pagos: [MetodoPago, number][], propina = 0) {
  const total = pagos.reduce((s, [, m]) => s + m, 0);
  const pedido = await AppDataSource.getRepository(Pedido).save({
    numeroPedido: correlativo++,
    tipoPedido: 'Mesa',
    idMesa: 1,
    idUsuario: idGarzon,
    cantidadComensales: 2,
    estadoPedido: 'Pagado',
    fechaHoraApertura: new Date(),
    fechaHoraCierre: new Date(),
  });
  const bruto = total - propina;
  const neto = Math.round(bruto / 1.19);
  const venta = await AppDataSource.getRepository(Venta).save({
    idPedido: pedido.idPedido,
    subtotalNeto: neto,
    montoIva: bruto - neto,
    propina,
    totalPagado: total,
    fechaHoraPago: new Date(),
  });
  for (const [metodoPago, monto] of pagos)
    await AppDataSource.getRepository(Pago).save({ idVenta: venta.idVenta, idCaja, metodoPago, monto });
}

describe('PR-16 / RF-16: caja, turnos, movimientos y arqueo', () => {
  let idCaja: number;

  it('sugiere el turno según la hora', () => {
    expect(turnoSugerido(new Date(2026, 0, 1, 9))).toBe('Mañana');
    expect(turnoSugerido(new Date(2026, 0, 1, 15))).toBe('Tarde');
    expect(turnoSugerido(new Date(2026, 0, 1, 20))).toBe('Noche');
  });

  it('sin caja abierta el estado lo informa (también al garzón, que cobra)', async () => {
    const res = await garzon.get('/api/caja/estado');
    expect(res.body).toMatchObject({ abierta: false, caja: null });
    expect((await garzon.get('/api/caja/actual')).status).toBe(403);
  });

  it('el cajero abre la caja con saldo inicial; no puede haber otra abierta', async () => {
    const res = await cajero1.post('/api/caja/abrir').send({ turno: 'Tarde', saldoInicial: 50000 });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      estado: 'Abierta',
      turno: 'Tarde',
      saldoInicial: 50000,
      totales: { efectivoEsperado: 50000 },
    });
    idCaja = res.body.idCaja;
    expect((await cajero2.post('/api/caja/abrir').send({ turno: 'Tarde', saldoInicial: 0 })).status).toBe(
      409,
    );
    expect((await garzon.post('/api/caja/abrir').send({ turno: 'Tarde', saldoInicial: 0 })).status).toBe(403);
    expect((await garzon.get('/api/caja/estado')).body).toMatchObject({
      abierta: true,
      caja: { idCaja, turno: 'Tarde' },
    });
  });

  it('valida montos enteros y el turno', async () => {
    expect(
      (await cajero2.post('/api/caja/abrir').send({ turno: 'Madrugada', saldoInicial: 1000 })).status,
    ).toBe(400);
    expect(
      (await cajero1.post(`/api/caja/${idCaja}/movimientos`).send({ tipo: 'Deposito', monto: 100.5 })).status,
    ).toBe(400);
    expect(
      (await cajero1.post(`/api/caja/${idCaja}/movimientos`).send({ tipo: 'Pago Proveedor', monto: 1000 }))
        .status,
    ).toBe(400);
  });

  it('suma las ventas por medio de pago y calcula el efectivo esperado (depósito = retiro al banco)', async () => {
    await ventaPagada(idCaja, [['Efectivo', 13200]], 1200);
    await ventaPagada(idCaja, [
      ['Débito', 8000],
      ['Efectivo', 2000],
    ]);
    await ventaPagada(idCaja, [['Crédito', 15000]], 1500);

    await cajero1
      .post(`/api/caja/${idCaja}/movimientos`)
      .send({ tipo: 'Deposito', monto: 30000, motivo: 'Depósito banco' });
    const res = await cajero1
      .post(`/api/caja/${idCaja}/movimientos`)
      .send({ tipo: 'Pago Proveedor', monto: 5000, motivo: 'Pan amasado' });
    expect(res.status).toBe(201);
    expect(res.body.movimientos).toHaveLength(2);
    expect(res.body.totales).toEqual({
      cantidadVentas: 3,
      ventasEfectivo: 15200,
      ventasDebito: 8000,
      ventasCredito: 15000,
      totalCobrado: 38200,
      propinas: 2700,
      depositos: 30000,
      pagosProveedor: 5000,
      efectivoEsperado: 50000 + 15200 - 30000 - 5000,
      diferencia: null,
    });
  });

  it('no permite retirar más efectivo del que hay en caja', async () => {
    const res = await cajero1
      .post(`/api/caja/${idCaja}/movimientos`)
      .send({ tipo: 'Deposito', monto: 40000 });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/disponible \$30\.200/);
  });

  it('otro cajero puede cerrar la caja (cambio de turno) y se registra la diferencia del arqueo', async () => {
    const res = await cajero2.post(`/api/caja/${idCaja}/cerrar`).send({ saldoContado: 29700 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      estado: 'Cerrada',
      saldoContado: 29700,
      totales: { efectivoEsperado: 30200, diferencia: -500 },
    });
    expect(res.body.fechaHoraCierre).not.toBeNull();
  });

  it('una caja cerrada no admite movimientos ni otro cierre, y luego se puede abrir otra', async () => {
    expect(
      (await cajero1.post(`/api/caja/${idCaja}/movimientos`).send({ tipo: 'Deposito', monto: 100 })).status,
    ).toBe(409);
    expect((await cajero1.post(`/api/caja/${idCaja}/cerrar`).send({ saldoContado: 1 })).status).toBe(409);
    const nueva = await admin.post('/api/caja/abrir').send({ turno: 'Noche', saldoInicial: 20000 });
    expect(nueva.status).toBe(201);
    expect((await cajero1.get('/api/caja/actual')).body.idCaja).toBe(nueva.body.idCaja);
  });

  it('el historial muestra los turnos con su arqueo, del más reciente al más antiguo', async () => {
    const lista = (await cajero1.get('/api/caja/historial')).body as {
      idCaja: number;
      diferencia: number | null;
    }[];
    expect(lista[0].diferencia).toBeNull();
    expect(lista[1]).toMatchObject({ idCaja, diferencia: -500 });
    expect((await garzon.get('/api/caja/historial')).status).toBe(403);
  });
});
