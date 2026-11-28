import ExcelJS from 'exceljs';
import { AppDataSource } from '../../src/config/data-source';
import {
  Caja,
  Categoria,
  Comanda,
  DetallePedido,
  InventarioLote,
  Mesa,
  MovimientoInventario,
  Pago,
  Pedido,
  ProductoMenu,
  Proveedor,
  Venta,
  type MetodoPago,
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
const m = () => AppDataSource.manager;
let idGarzon: number;
let idCajero: number;
let empanada: ProductoMenu;
let cafe: ProductoMenu;
let lote: InventarioLote;
let idCaja: number;
let numero = 1;

/** Venta histórica con fecha/hora controladas (local). */
async function venta(o: {
  fecha: string;
  hora: number;
  minutosMesa?: number;
  idMesa?: number | null;
  idUsuario: number;
  caja?: boolean;
  comensales?: number;
  items: [ProductoMenu, number][];
  propina?: number;
  pagos?: MetodoPago;
}) {
  const [y, mo, d] = o.fecha.split('-').map(Number);
  const cierre = new Date(y, mo - 1, d, o.hora, 30);
  const apertura = new Date(cierre.getTime() - (o.minutosMesa ?? 30) * 60000);
  const pedido = await m().save(Pedido, {
    numeroPedido: numero++,
    tipoPedido: o.idMesa ? 'Mesa' : 'Para Llevar',
    idMesa: o.idMesa ?? null,
    idUsuario: o.idUsuario,
    vinculadoCaja: !!o.caja,
    cantidadComensales: o.idMesa ? (o.comensales ?? 2) : null,
    estadoPedido: 'Pagado',
    fechaHoraApertura: apertura,
    fechaHoraCierre: cierre,
  });
  const comanda = await m().save(Comanda, {
    idPedido: pedido.idPedido,
    destino: 'Cocina',
    estadoPreparacion: 'Entregado',
    fechaHoraEnvio: apertura,
  });
  let bruto = 0;
  for (const [p, cant] of o.items) {
    const det = await m().save(DetallePedido, {
      idComanda: comanda.idComanda,
      idProducto: p.idProducto,
      cantidad: cant,
      precioUnitarioCobrado: p.precioVenta,
    });
    bruto += cant * p.precioVenta;
    if (p.controlaInventario) {
      await m().insert(MovimientoInventario, {
        idLote: lote.idLote,
        idDetallePedido: det.idDetallePedido,
        idUsuario: o.idUsuario,
        tipoMovimiento: 'Venta',
        motivo: 'Venta',
        cantidad: -cant,
        fechaHora: cierre,
      });
    }
  }
  const neto = Math.round(bruto / 1.19);
  const propina = o.propina ?? 0;
  const v = await m().save(Venta, {
    idPedido: pedido.idPedido,
    subtotalNeto: neto,
    montoIva: bruto - neto,
    propina,
    totalPagado: bruto + propina,
    fechaHoraPago: cierre,
  });
  await m().save(Pago, {
    idVenta: v.idVenta,
    idCaja,
    metodoPago: o.pagos ?? 'Efectivo',
    monto: bruto + propina,
  });
}

beforeAll(async () => {
  await prepararBaseDeDatos();
  admin = await sesion(ADMIN.email, ADMIN.password);
  const j = await crearUsuarioPrueba('Jefe de Local');
  jefe = await sesion(j.email, j.password);
  const g = await crearUsuarioPrueba('Garzón');
  idGarzon = g.idUsuario;
  garzon = await sesion(g.email, g.password);
  const c = await crearUsuarioPrueba('Cajero');
  idCajero = c.idUsuario;
  cajero = await sesion(c.email, c.password);

  const cocina = await m().findOneByOrFail(Categoria, { nombreCategoria: 'Empanadas' });
  const barra = await m().findOneByOrFail(Categoria, { nombreCategoria: 'Cafetería' });
  empanada = await m().save(ProductoMenu, {
    nombre: 'Empanada de Pino',
    idCategoria: cocina.idCategoria,
    precioVenta: 2380,
    controlaInventario: true,
    stockMinimo: 1,
  });
  cafe = await m().save(ProductoMenu, { nombre: 'Café', idCategoria: barra.idCategoria, precioVenta: 1190 });
  await m().save(ProductoMenu, { nombre: 'Té', idCategoria: barra.idCategoria, precioVenta: 1000 });
  const prov = await m().findOneByOrFail(Proveedor, {});
  lote = await m().save(InventarioLote, {
    idProducto: empanada.idProducto,
    idProveedor: prov.idProveedor,
    cantidadInicial: 100,
    stockActual: 90,
    costoUnitario: 800,
    fechaIngreso: new Date(2026, 0, 1),
  });
  for (const idMesa of [1, 2]) await m().save(Mesa, { idMesa, ubicacion: 'Salón', capacidadPersonas: 4 });
  idCaja = (
    await m().save(Caja, {
      idUsuario: idCajero,
      turno: 'Tarde',
      estado: 'Cerrada',
      saldoInicial: 10000,
      saldoContado: 10000,
      fechaHora: new Date(2026, 2, 2, 12),
      fechaHoraCierre: new Date(2026, 2, 2, 21),
    })
  ).idCaja;

  // Período del reporte: 2 y 3 de marzo de 2026. Período anterior: 28 feb y 1 mar.
  await venta({
    fecha: '2026-03-02',
    hora: 13,
    idMesa: 1,
    minutosMesa: 60,
    idUsuario: idGarzon,
    comensales: 4,
    items: [
      [empanada, 4],
      [cafe, 2],
    ],
    propina: 1190,
    pagos: 'Débito',
  });
  await venta({
    fecha: '2026-03-02',
    hora: 13,
    idMesa: 2,
    minutosMesa: 30,
    idUsuario: idGarzon,
    comensales: 2,
    items: [[empanada, 1]],
  });
  await venta({
    fecha: '2026-03-03',
    hora: 19,
    idMesa: 1,
    minutosMesa: 90,
    idUsuario: idCajero,
    caja: true,
    comensales: 2,
    items: [[cafe, 2]],
    propina: 238,
  });
  await venta({
    fecha: '2026-03-03',
    hora: 20,
    idUsuario: idCajero,
    caja: true,
    items: [[empanada, 2]],
    pagos: 'Crédito',
  });
  await venta({ fecha: '2026-03-01', hora: 15, idMesa: 2, idUsuario: idGarzon, items: [[cafe, 1]] }); // período anterior

  await m().insert(MovimientoInventario, {
    idLote: lote.idLote,
    idUsuario: idGarzon,
    tipoMovimiento: 'Merma',
    motivo: 'Se rompió',
    cantidad: -3,
    fechaHora: new Date(2026, 2, 3, 12),
  });
});
afterAll(cerrarBaseDeDatos);

const URL = '/api/reportes?desde=2026-03-02&hasta=2026-03-03';

describe('PR-12 / RF-12: métricas y reportes', () => {
  let r: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

  beforeAll(async () => {
    r = (await jefe.get(URL)).body;
  });

  it('ventas, ticket promedio general y por persona (ventas = consumo con IVA; propina aparte)', () => {
    // Consumos: 11.900 + 2.380 + 2.380 + 4.760 = 21.420 en 4 ventas
    expect(r.kpis).toEqual({
      ventas: 21420,
      ticketPromedio: 5355,
      ticketPorPersona: Math.round((11900 + 2380 + 2380) / 8),
      comensales: 8,
    });
  });

  it('solo incluye las métricas que pide RF-12 (y sus desgloses para los gráficos)', () => {
    expect(Object.keys(r).sort()).toEqual(
      [
        'alertas',
        'anterior',
        'porDiaHora',
        'rentabilidad',
        'garzones',
        'kpis',
        'mesas',
        'periodo',
        'porCategoria',
        'porHora',
        'porMedioPago',
        'productos',
        'serie',
      ].sort(),
    );
    expect(Object.keys(r.alertas).sort()).toEqual(['porVencer', 'stockBajo']);
  });

  it('compara con el período anterior de la misma cantidad de días', () => {
    // 2–3 mar (2 días) → 28 feb–1 mar: solo la venta de 1.190 del domingo 1 de marzo.
    expect(r.anterior.periodo).toEqual({ desde: '2026-02-28', hasta: '2026-03-01', dias: 2 });
    expect(r.anterior.kpis.ventas).toBe(1190);
    expect(r.anterior.serie.map((x: { ventas: number }) => x.ventas)).toEqual([0, 1190]);
    expect(r.anterior).toHaveProperty('ocupacionPct');
    expect(r.anterior).toHaveProperty('rotacionPromedioMinutos');
  });

  it('ventas por día de la semana y hora (0 = lunes) cuadran con la serie diaria', () => {
    const porDia = (dia: number) =>
      r.porDiaHora
        .filter((x: { dia: number }) => x.dia === dia)
        .reduce((s: number, x: { ventas: number }) => s + x.ventas, 0);
    expect(porDia(0)).toBe(14280); // lunes 2 de marzo
    expect(porDia(1)).toBe(7140); // martes 3 de marzo
    expect(r.porDiaHora.every((x: { dia: number }) => [0, 1].includes(x.dia))).toBe(true);
  });

  it('matriz de rentabilidad: productos vendidos con costo, ubicados según la mediana', () => {
    const { medianaUnidades, medianaMargenPct, productos } = r.rentabilidad;
    expect(productos.length).toBeGreaterThan(0);
    for (const p of productos) {
      expect(p.margenPct).not.toBeNull();
      const esperado =
        p.unidades >= medianaUnidades
          ? p.margenPct >= medianaMargenPct
            ? 'Estrella'
            : 'Popular de bajo margen'
          : p.margenPct >= medianaMargenPct
            ? 'Rentable poco vendido'
            : 'A revisar';
      expect(p.cuadrante).toBe(esperado);
    }
  });

  it('ventas por día (completa días sin ventas), por semana y por mes', async () => {
    expect(r.serie).toEqual([
      { periodo: '2026-03-02', cantidad: 2, ventas: 14280 },
      { periodo: '2026-03-03', cantidad: 2, ventas: 7140 },
    ]);
    const semana = (await jefe.get('/api/reportes?desde=2026-02-28&hasta=2026-03-03&agrupacion=semana')).body
      .serie;
    expect(semana.map((x: { periodo: string }) => x.periodo)).toEqual(['2026-02-23', '2026-03-02']);
    const mes = (await jefe.get('/api/reportes?desde=2026-02-28&hasta=2026-03-03&agrupacion=mes')).body.serie;
    expect(mes.map((x: { periodo: string; cantidad: number }) => [x.periodo, x.cantidad])).toEqual([
      ['2026-03-01', 5],
    ]);
    const dias = (await jefe.get('/api/reportes?desde=2026-03-01&hasta=2026-03-04')).body.serie;
    expect(dias.map((x: { ventas: number }) => x.ventas)).toEqual([1190, 14280, 7140, 0]);
  });

  it('ventas por franja horaria, medio de pago y categoría', () => {
    expect(r.porHora).toEqual([
      { hora: 13, cantidad: 2, ventas: 14280 },
      { hora: 19, cantidad: 1, ventas: 2380 },
      { hora: 20, cantidad: 1, ventas: 4760 },
    ]);
    expect(r.porMedioPago).toEqual(
      expect.arrayContaining([
        { metodoPago: 'Débito', monto: 13090, ventas: 1 },
        { metodoPago: 'Crédito', monto: 4760, ventas: 1 },
        { metodoPago: 'Efectivo', monto: 4998, ventas: 2 },
      ]),
    );
    expect(r.porCategoria[0]).toMatchObject({ categoria: 'Empanadas', unidades: 7, ventas: 16660 });
  });

  it('productos más y menos vendidos, con margen bruto estimado según el costo de los lotes', () => {
    expect(r.productos[0]).toMatchObject({
      producto: 'Empanada de Pino',
      unidades: 7,
      ventas: 16660,
      ventasNetas: 14000,
      costo: 5600,
      margen: 8400,
      margenPct: 60,
    });
    const cafeR = r.productos.find((p: { producto: string }) => p.producto === 'Café');
    expect(cafeR).toMatchObject({ unidades: 4, costo: null, margen: null });
    expect(r.productos.at(-1)).toMatchObject({ producto: 'Té', unidades: 0 });
  });

  it('propinas y rendimiento por garzón; las mesas vinculadas a Caja se agrupan como Caja', () => {
    expect(r.garzones).toEqual([
      expect.objectContaining({
        responsable: 'Garzón de prueba',
        esCaja: false,
        atenciones: 2,
        ventas: 14280,
        propinas: 1190,
        comensales: 6,
      }),
      expect.objectContaining({
        responsable: 'Caja',
        esCaja: true,
        atenciones: 2,
        ventas: 7140,
        propinas: 238,
      }),
    ]);
  });

  it('rotación y ocupación de mesas según el horario de atención (12:00–21:00 por defecto)', () => {
    // Minutos ocupados: mesa 1 = 60 + 90, mesa 2 = 30. Disponible: 540 min × 2 días.
    expect(r.mesas).toMatchObject({
      horario: { horaApertura: '12:00', horaCierre: '21:00' },
      dias: 2,
      rotacionPromedioMinutos: 60,
    });
    expect(r.mesas.mesas[0]).toMatchObject({
      idMesa: 1,
      atenciones: 2,
      rotacionMinutos: 75,
      ocupacionPct: 13.9,
    });
    expect(r.mesas.ocupacionPct).toBe(Math.round((180 / (1080 * 2)) * 1000) / 10);
  });

  it('alertas de stock bajo y de productos próximos a vencer, con su detalle', async () => {
    const cat = await m().findOneByOrFail(Categoria, { nombreCategoria: 'Bebidas y Jugos' });
    const bebida = await m().save(ProductoMenu, {
      nombre: 'Bebida lata',
      idCategoria: cat.idCategoria,
      precioVenta: 1500,
      controlaInventario: true,
      stockMinimo: 10,
    });
    const prov = await m().findOneByOrFail(Proveedor, {});
    await m().save(InventarioLote, {
      idProducto: bebida.idProducto,
      idProveedor: prov.idProveedor,
      cantidadInicial: 3,
      stockActual: 3,
      costoUnitario: 600,
      fechaIngreso: new Date(),
      fechaVencimiento: sumarDias(fechaLocalISO(), 5),
    });
    const a = (await jefe.get(URL)).body.alertas;
    expect(a.stockBajo).toEqual([
      { producto: 'Bebida lata', categoria: 'Bebidas y Jugos', disponible: 3, stockMinimo: 10 },
    ]);
    expect(a.porVencer).toEqual([
      expect.objectContaining({ producto: 'Bebida lata', stockActual: 3, diasParaVencer: 5 }),
    ]);
  });

  it('solo Administrador y Jefe ven reportes; valida el período', async () => {
    expect((await garzon.get(URL)).status).toBe(403);
    expect((await cajero.get(URL)).status).toBe(403);
    expect((await admin.get('/api/reportes?desde=2026-03-05&hasta=2026-03-01')).status).toBe(400);
    expect((await admin.get('/api/reportes?desde=2025-01-01&hasta=2026-03-01')).status).toBe(400);
  });
});

describe('Horario de atención configurable', () => {
  it('el Administrador lo cambia y la ocupación se recalcula; el Jefe solo lo lee', async () => {
    expect(
      (await jefe.put('/api/configuracion/horario').send({ horaApertura: '10:00', horaCierre: '22:00' }))
        .status,
    ).toBe(403);
    expect(
      (await admin.put('/api/configuracion/horario').send({ horaApertura: '22:00', horaCierre: '10:00' }))
        .status,
    ).toBe(400);
    expect(
      (await admin.put('/api/configuracion/horario').send({ horaApertura: '9:00', horaCierre: '10:00' }))
        .status,
    ).toBe(400);
    const ok = await admin
      .put('/api/configuracion/horario')
      .send({ horaApertura: '10:00', horaCierre: '22:00' });
    expect(ok.body).toEqual({ horaApertura: '10:00', horaCierre: '22:00' });
    expect((await jefe.get('/api/configuracion/horario')).body).toEqual({
      horaApertura: '10:00',
      horaCierre: '22:00',
    });
    const r = (await jefe.get(URL)).body;
    expect(r.mesas.ocupacionPct).toBe(Math.round((180 / (720 * 2 * 2)) * 1000) / 10);
  });
});

describe('Exportación a Excel por secciones', () => {
  const binario = (res: import('superagent').Response, cb: (err: Error | null, body: Buffer) => void) => {
    const partes: Buffer[] = [];
    res.on('data', (c: Buffer) => partes.push(c));
    res.on('end', () => cb(null, Buffer.concat(partes)));
  };

  it('lista las secciones agrupadas por categoría', async () => {
    const s = (await jefe.get('/api/reportes/secciones')).body as {
      id: string;
      categoria: string;
      titulo: string;
    }[];
    expect(s.map((x) => x.categoria)).toEqual(
      expect.arrayContaining(['Resumen', 'Ventas', 'Productos', 'Garzones', 'Mesas', 'Inventario']),
    );
    expect(s.find((x) => x.id === 'garzones')?.titulo).toBe('Propinas y rendimiento por garzón');
    expect(s.map((x) => x.id)).toEqual(expect.arrayContaining(['ventas-dia-hora', 'productos-rentabilidad']));
  });

  it('genera un .xlsx con una hoja por sección elegida y los montos como números', async () => {
    const res = await jefe
      .get('/api/reportes/excel?desde=2026-03-02&hasta=2026-03-03&secciones=garzones,resumen,no-existe')
      .buffer(true)
      .parse(binario);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/spreadsheetml/);
    expect(res.headers['content-disposition']).toMatch(/reporte-rey-mago_2026-03-02_2026-03-03\.xlsx/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Resumen', 'Garzones']);
    const resumen = wb.worksheets[0];
    expect(resumen.getRow(4).values).toEqual([
      undefined,
      'Indicador',
      'Valor',
      'Período anterior',
      'Variación %',
    ]);
    expect(resumen.getRow(5).getCell(3).value).toBe(1190);
    const hoja = wb.worksheets[1];
    expect(hoja.getRow(4).values).toEqual([
      undefined,
      'Responsable',
      'Atenciones',
      'Comensales',
      'Ventas',
      'Ticket promedio',
      'Propinas',
      'Propina %',
    ]);
    expect(hoja.getRow(5).getCell(1).value).toBe('Garzón de prueba');
    expect(hoja.getRow(5).getCell(4).value).toBe(14280);
    expect(hoja.getRow(5).getCell(4).numFmt).toContain('$');
  });

  it('exige al menos una sección y respeta permisos', async () => {
    expect((await jefe.get('/api/reportes/excel?secciones=')).status).toBe(400);
    expect((await garzon.get('/api/reportes/excel?secciones=resumen')).status).toBe(403);
  });
});
