/**
 * PR-NF04 / RNF-04: rendimiento con volumen.
 *
 * Carga un historial realista directamente en MySQL (por defecto 180 días con 150 ventas diarias,
 * unas 27.000 ventas y 80.000 líneas de pedido) y mide por HTTP las operaciones principales de
 * consulta, registro y actualización, en secuencia y con 20 garzones a la vez.
 * Ninguna operación puede tardar más de 5 segundos.
 *
 * Se ejecuta aparte de la suite normal: `npm run test:carga`.
 * Volumen configurable con CARGA_DIAS y CARGA_PEDIDOS_DIA.
 */
import { performance } from 'node:perf_hooks';
import bcrypt from 'bcryptjs';
import { AppDataSource } from '../../src/config/data-source';
import { hashPassword } from '../../src/auth/password';
import { ivaDesde } from '../../src/utils/money';
import { calcularDv, formatearRut } from '../../src/utils/rut';
import { fechaLocalISO, sumarDias } from '../../src/utils/fechas';
import { ADMIN, sesion } from '../helpers/api';
import { cerrarBaseDeDatos, prepararBaseDeDatos } from '../helpers/db';

const DIAS = Number(process.env.CARGA_DIAS ?? 180);
const PEDIDOS_DIA = Number(process.env.CARGA_PEDIDOS_DIA ?? 150);
const LIMITE_MS = 5000;
const GARZONES = 20;
const MESAS = 40;
const PRODUCTOS = 120;
const PASSWORD = 'Carga.1234';

type Agente = Awaited<ReturnType<typeof sesion>>;
type Medicion = { operacion: string; ms: number };
const mediciones: Medicion[] = [];

async function medir<T>(operacion: string, fn: () => Promise<T>): Promise<T> {
  const t = performance.now();
  const r = await fn();
  mediciones.push({ operacion, ms: Math.round(performance.now() - t) });
  return r;
}

/** Generador pseudoaleatorio con semilla: el volumen es el mismo en cada ejecución. */
function azar(semilla: number) {
  let s = semilla;
  return (n: number) => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s % n;
  };
}

async function insertar(tabla: string, columnas: string[], filas: unknown[][]) {
  for (let i = 0; i < filas.length; i += 2000) {
    await AppDataSource.query(`INSERT INTO ${tabla} (${columnas.join(',')}) VALUES ?`, [
      filas.slice(i, i + 2000),
    ]);
  }
}

const hora = (dia: string, minutos: number) =>
  `${dia} ${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}:00`;

const volumen = { usuarios: 0, productos: 0, lotes: 0, pedidos: 0, lineas: 0, movimientos: 0 };

/** Historial completo con las mismas reglas que exigen las restricciones de la base. */
async function cargarVolumen() {
  const r = azar(42);
  const hash = await hashPassword(PASSWORD);
  const [{ id_rol: rolGarzon }] = await AppDataSource.query(
    `SELECT id_rol FROM rol WHERE nombre_rol = 'Garzón'`,
  );
  const [{ id_rol: rolCajero }] = await AppDataSource.query(
    `SELECT id_rol FROM rol WHERE nombre_rol = 'Cajero'`,
  );
  const usuarios: unknown[][] = [];
  for (let i = 0; i < GARZONES + 3; i++) {
    const cuerpo = String(30_000_000 + i);
    const esCajero = i >= GARZONES;
    usuarios.push([
      100 + i,
      esCajero ? rolCajero : rolGarzon,
      formatearRut(cuerpo + calcularDv(cuerpo)),
      `${esCajero ? 'Cajero' : 'Garzón'} carga ${i}`,
      `${esCajero ? 'cajero' : 'garzon'}${i}@carga.cl`,
      hash,
    ]);
  }
  await insertar('usuario', ['id_usuario', 'id_rol', 'rut', 'nombre', 'email', 'contrasena'], usuarios);
  const garzones = usuarios.slice(0, GARZONES).map((u) => u[0] as number);
  const cajero = usuarios[GARZONES][0] as number;

  // Productos: la mitad son empanadas con control de inventario (Cocina); el resto bebidas y café (Barra).
  const productos: { id: number; precio: number; inventario: boolean; categoria: number }[] = [];
  for (let i = 0; i < PRODUCTOS; i++) {
    const inventario = i % 2 === 0;
    productos.push({
      id: 1000 + i,
      precio: 1500 + r(30) * 100,
      inventario,
      categoria: inventario ? 1 : 2 + (i % 4 === 1 ? 0 : 1),
    });
  }
  await insertar(
    'producto_menu',
    ['id_producto', 'nombre', 'id_categoria', 'precio_venta', 'controla_inventario', 'stock_minimo'],
    productos.map((p) => [
      p.id,
      `Producto carga ${p.id}`,
      p.categoria,
      p.precio,
      p.inventario ? 1 : 0,
      p.inventario ? 20 : null,
    ]),
  );
  const cocina = productos.filter((p) => p.inventario);
  const barra = productos.filter((p) => !p.inventario);

  await insertar(
    'mesa',
    ['id_mesa', 'ubicacion', 'capacidad_personas'],
    Array.from({ length: MESAS }, (_, i) => [i + 1, i < 25 ? 'Salón' : 'Terraza', 6]),
  );

  // 10 lotes por producto inventariable; el historial consume del primero.
  const hoy = fechaLocalISO();
  const inicio = sumarDias(hoy, -DIAS);
  const lotes: unknown[][] = [];
  const consumo = new Map<number, number>();
  const lotePrincipal = new Map<number, number>();
  let idLote = 1;
  for (const p of cocina) {
    for (let k = 0; k < 10; k++) {
      lotes.push([
        idLote,
        p.id,
        1,
        50_000,
        50_000,
        700,
        `${inicio} 09:00:00`,
        k === 9 ? sumarDias(hoy, 5) : sumarDias(hoy, 60 + k),
      ]);
      if (k === 0) lotePrincipal.set(p.id, idLote);
      idLote++;
    }
  }

  const cajas: unknown[][] = [];
  const pedidos: unknown[][] = [];
  const comandas: unknown[][] = [];
  const lineas: unknown[][] = [];
  const ventas: unknown[][] = [];
  const pagos: unknown[][] = [];
  const movimientos: unknown[][] = [];
  let idPedido = 1;
  let idComanda = 1;
  let idLinea = 1;
  let idPago = 1;
  let idMovimiento = 1;
  for (let d = 0; d < DIAS; d++) {
    const dia = sumarDias(inicio, d);
    const idCaja = d + 1;
    cajas.push([idCaja, cajero, 'Tarde', 'Cerrada', 50_000, 50_000, `${dia} 11:00:00`, `${dia} 22:00:00`]);
    for (let n = 1; n <= PEDIDOS_DIA; n++) {
      const mesa = r(10) < 9;
      const garzon = garzones[r(GARZONES)];
      const apertura = 12 * 60 + r(9 * 60);
      const cierre = apertura + 20 + r(40);
      let bruto = 0;
      const items = [
        { p: cocina[r(cocina.length)], destino: 'Cocina' },
        { p: cocina[r(cocina.length)], destino: 'Cocina' },
        { p: barra[r(barra.length)], destino: 'Barra' },
      ];
      const idsComanda: Record<string, number> = {};
      for (const destino of ['Cocina', 'Barra']) {
        idsComanda[destino] = idComanda;
        comandas.push([idComanda++, idPedido, destino, 'Entregado', hora(dia, apertura + 2)]);
      }
      for (const it of items) {
        const cantidad = 1 + r(3);
        bruto += cantidad * it.p.precio;
        lineas.push([idLinea, idsComanda[it.destino], it.p.id, cantidad, it.p.precio]);
        if (it.p.inventario) {
          const lote = lotePrincipal.get(it.p.id)!;
          consumo.set(lote, (consumo.get(lote) ?? 0) + cantidad);
          movimientos.push([idMovimiento++, lote, idLinea, garzon, 'Venta', -cantidad, hora(dia, cierre)]);
        }
        idLinea++;
      }
      const { neto, iva } = ivaDesde(bruto);
      const propina = mesa ? Math.round(bruto * 0.1) : 0;
      pedidos.push([
        idPedido,
        n,
        mesa ? 'Mesa' : 'Para Llevar',
        mesa ? 1 + r(MESAS) : null,
        garzon,
        mesa ? 1 + r(6) : null,
        'Pagado',
        hora(dia, apertura),
        hora(dia, cierre),
      ]);
      ventas.push([idPedido, idPedido, neto, iva, propina, bruto + propina, hora(dia, cierre)]);
      pagos.push([idPago++, idPedido, idCaja, ['Efectivo', 'Débito', 'Crédito'][r(3)], bruto + propina]);
      idPedido++;
    }
  }
  // Movimiento de ingreso de cada lote y stock actual coherente con lo vendido (RNF-09).
  for (const l of lotes) {
    const usado = consumo.get(l[0] as number) ?? 0;
    l[4] = 50_000 - usado;
    movimientos.push([idMovimiento++, l[0], null, 1, 'Ingreso', 50_000, l[6]]);
  }
  await insertar(
    'inventario_lote',
    [
      'id_lote',
      'id_producto',
      'id_proveedor',
      'cantidad_inicial',
      'stock_actual',
      'costo_unitario',
      'fecha_ingreso',
      'fecha_vencimiento',
    ],
    lotes,
  );
  await insertar(
    'caja',
    [
      'id_caja',
      'id_usuario',
      'turno',
      'estado',
      'saldo_inicial',
      'saldo_contado',
      'fecha_hora',
      'fecha_hora_cierre',
    ],
    cajas,
  );
  await insertar(
    'pedido',
    [
      'id_pedido',
      'numero_pedido',
      'tipo_pedido',
      'id_mesa',
      'id_usuario',
      'cantidad_comensales',
      'estado_pedido',
      'fecha_hora_apertura',
      'fecha_hora_cierre',
    ],
    pedidos,
  );
  await insertar(
    'comanda',
    ['id_comanda', 'id_pedido', 'destino', 'estado_preparacion', 'fecha_hora_envio'],
    comandas,
  );
  await insertar(
    'detalle_pedido',
    ['id_detalle_pedido', 'id_comanda', 'id_producto', 'cantidad', 'precio_unitario_cobrado'],
    lineas,
  );
  await insertar(
    'venta',
    ['id_venta', 'id_pedido', 'subtotal_neto', 'monto_iva', 'propina', 'total_pagado', 'fecha_hora_pago'],
    ventas,
  );
  await insertar('pago', ['id_pago', 'id_venta', 'id_caja', 'metodo_pago', 'monto'], pagos);
  await insertar(
    'movimiento_inventario',
    [
      'id_movimiento',
      'id_lote',
      'id_detalle_pedido',
      'id_usuario',
      'tipo_movimiento',
      'cantidad',
      'fecha_hora',
    ],
    movimientos,
  );
  // Tras una carga masiva InnoDB tarda en actualizar sus estadísticas; una base en uso ya las tiene.
  await AppDataSource.query(
    'ANALYZE TABLE usuario, producto_menu, mesa, inventario_lote, caja, pedido, comanda, detalle_pedido, venta, pago, movimiento_inventario',
  );
  Object.assign(volumen, {
    usuarios: usuarios.length + 1,
    productos: productos.length,
    lotes: lotes.length,
    pedidos: pedidos.length,
    lineas: lineas.length,
    movimientos: movimientos.length,
  });
  return { cocina, barra };
}

let admin: Agente;
let cajero: Agente;
const garzones: Agente[] = [];
let productosCocina: { id: number }[] = [];
let productosBarra: { id: number }[] = [];
const hoy = () => fechaLocalISO();

beforeAll(async () => {
  await prepararBaseDeDatos();
  const t = performance.now();
  const { cocina, barra } = await cargarVolumen();
  productosCocina = cocina;
  productosBarra = barra;
  console.log(`Volumen cargado en ${Math.round(performance.now() - t)} ms:`, volumen);
  admin = await sesion(ADMIN.email, ADMIN.password);
  cajero = await sesion('cajero20@carga.cl', PASSWORD);
  for (let i = 0; i < GARZONES; i++) garzones.push(await sesion(`garzon${i}@carga.cl`, PASSWORD));
}, 300_000);

afterAll(async () => {
  const resumen = new Map<string, number[]>();
  for (const m of mediciones) resumen.set(m.operacion, [...(resumen.get(m.operacion) ?? []), m.ms]);
  console.table(
    [...resumen].map(([operacion, ms]) => ({
      operacion,
      veces: ms.length,
      'promedio ms': Math.round(ms.reduce((a, b) => a + b, 0) / ms.length),
      'máximo ms': Math.max(...ms),
    })),
  );
  await cerrarBaseDeDatos();
});

describe('PR-NF04 / RNF-04: rendimiento con volumen', () => {
  it('inicio de sesión con el costo de bcrypt de producción (12)', async () => {
    const hash12 = await bcrypt.hash(PASSWORD, 12);
    await AppDataSource.query(`UPDATE usuario SET contrasena = ? WHERE email = 'cajero21@carga.cl'`, [
      hash12,
    ]);
    await medir('Login (bcrypt costo 12)', () => sesion('cajero21@carga.cl', PASSWORD));
  });

  it('consultas de la operación diaria', async () => {
    const g = garzones[0];
    await medir('Mapa de mesas', () => g.get('/api/mesas').expect(200));
    await medir('Catálogo para tomar pedido', () => g.get('/api/pedidos/catalogo').expect(200));
    await medir('Comandas pendientes (Cocina)', () => g.get('/api/comandas?destino=Cocina').expect(200));
    await medir('Estado de caja', () => cajero.get('/api/caja/estado').expect(200));
  });

  it('flujo completo de una mesa: abrir, enviar, entregar y cobrar', async () => {
    await medir('Abrir caja', () =>
      cajero.post('/api/caja/abrir').send({ turno: 'Tarde', saldoInicial: 50_000 }).expect(201),
    );
    const g = garzones[0];
    const pedido = (
      await medir('Abrir mesa', () =>
        g.post('/api/mesas/1/abrir').send({ cantidadComensales: 4 }).expect(201),
      )
    ).body;
    const envio = (
      await medir('Enviar comanda (Cocina + Barra)', () =>
        g
          .post(`/api/pedidos/${pedido.idPedido}/comandas`)
          .send({
            items: [
              { idProducto: productosCocina[0].id, cantidad: 3 },
              { idProducto: productosCocina[1].id, cantidad: 2 },
              { idProducto: productosBarra[0].id, cantidad: 2 },
            ],
          })
          .expect(201),
      )
    ).body;
    for (const c of envio.comandas)
      await medir('Marcar comanda entregada', () =>
        g.patch(`/api/comandas/${c.idComanda}/entregar`).expect(200),
      );
    const cuenta = (
      await medir('Ver pedido / cuenta', () => cajero.get(`/api/pedidos/${pedido.idPedido}`).expect(200))
    ).body;
    const total = cuenta.totales.bruto;
    await medir('Cobrar (IVA, pago y rebaja FEFO)', () =>
      cajero
        .post(`/api/ventas/pedido/${pedido.idPedido}/cobrar`)
        .send({ propina: 0, pagos: [{ metodoPago: 'Efectivo', monto: total }] })
        .expect(201),
    );
  });

  it(`${GARZONES} garzones a la vez abren mesa y envían comandas con el mismo producto con stock`, async () => {
    const inicio = performance.now();
    await Promise.all(
      garzones.map(async (g, i) => {
        const mesa = i + 2;
        const p = (
          await medir('Abrir mesa (concurrente)', () =>
            g.post(`/api/mesas/${mesa}/abrir`).send({ cantidadComensales: 2 }).expect(201),
          )
        ).body;
        const envio = (
          await medir('Enviar comanda (concurrente)', () =>
            g
              .post(`/api/pedidos/${p.idPedido}/comandas`)
              .send({
                items: [
                  { idProducto: productosCocina[0].id, cantidad: 1 },
                  { idProducto: productosBarra[1].id, cantidad: 1 },
                ],
              })
              .expect(201),
          )
        ).body;
        for (const c of envio.comandas) await g.patch(`/api/comandas/${c.idComanda}/entregar`).expect(200);
      }),
    );
    mediciones.push({
      operacion: `${GARZONES} mesas en paralelo (total)`,
      ms: Math.round(performance.now() - inicio),
    });
  });

  it(`${GARZONES} cobros simultáneos sin duplicar ventas ni dejar stock negativo`, async () => {
    const abiertos: { id_pedido: number }[] = await AppDataSource.query(
      `SELECT id_pedido FROM pedido WHERE estado_pedido = 'Abierto' AND tipo_pedido = 'Mesa'`,
    );
    expect(abiertos).toHaveLength(GARZONES);
    await Promise.all(
      abiertos.map(async ({ id_pedido }) => {
        const cuenta = (await cajero.get(`/api/pedidos/${id_pedido}`).expect(200)).body;
        const total = cuenta.totales.bruto;
        await medir('Cobrar (concurrente)', () =>
          cajero
            .post(`/api/ventas/pedido/${id_pedido}/cobrar`)
            .send({ propina: 0, pagos: [{ metodoPago: 'Débito', monto: total }] })
            .expect(201),
        );
      }),
    );
    const [{ negativos }] = await AppDataSource.query(
      `SELECT COUNT(*) AS negativos FROM inventario_lote WHERE stock_actual < 0`,
    );
    expect(Number(negativos)).toBe(0);
    const [{ abiertosRestantes }] = await AppDataSource.query(
      `SELECT COUNT(*) AS abiertosRestantes FROM pedido WHERE estado_pedido = 'Abierto'`,
    );
    expect(Number(abiertosRestantes)).toBe(0);
  });

  it('inventario: stock, alertas, lotes, movimientos y merma', async () => {
    const jefe = admin;
    await medir('Stock por producto', () => jefe.get('/api/inventario/stock').expect(200));
    await medir('Alertas de inventario', () => jefe.get('/api/inventario/alertas').expect(200));
    await medir('Lotes', () => jefe.get('/api/inventario/lotes').expect(200));
    await medir('Movimientos (200 más recientes)', () => jefe.get('/api/inventario/movimientos').expect(200));
    await medir('Movimientos filtrados por período y tipo', () =>
      jefe
        .get(
          `/api/inventario/movimientos?tipo=Venta&desde=${sumarDias(hoy(), -30)}&hasta=${hoy()}&limite=500`,
        )
        .expect(200),
    );
    const [{ id_lote }] = await AppDataSource.query(
      `SELECT id_lote FROM inventario_lote ORDER BY id_lote LIMIT 1`,
    );
    await medir('Registrar merma', () =>
      garzones[0]
        .post('/api/inventario/mermas')
        .send({ idLote: id_lote, cantidad: 1, motivo: 'Se rompió' })
        .expect(201),
    );
  });

  it('reportes RF-12 por día, mes, seis meses y un año, y exportación a Excel', async () => {
    const h = hoy();
    await medir('Reporte del día', () => admin.get(`/api/reportes?desde=${h}&hasta=${h}`).expect(200));
    await medir('Reporte de 30 días', () =>
      admin.get(`/api/reportes?desde=${sumarDias(h, -29)}&hasta=${h}`).expect(200),
    );
    await medir('Reporte de 180 días (por semana)', () =>
      admin.get(`/api/reportes?desde=${sumarDias(h, -179)}&hasta=${h}&agrupacion=semana`).expect(200),
    );
    await medir('Reporte de 1 año (por mes)', () =>
      admin.get(`/api/reportes?desde=${sumarDias(h, -365)}&hasta=${h}&agrupacion=mes`).expect(200),
    );
    const secciones = (await admin.get('/api/reportes/secciones').expect(200)).body as { id: string }[];
    const ids = secciones.map((x) => x.id).join(',');
    await medir('Excel con todas las secciones (180 días)', () =>
      admin.get(`/api/reportes/excel?desde=${sumarDias(h, -179)}&hasta=${h}&secciones=${ids}`).expect(200),
    );
  });

  it(`ninguna operación supera ${LIMITE_MS / 1000} segundos`, () => {
    const lentas = mediciones.filter((m) => m.ms > LIMITE_MS && !m.operacion.endsWith('(total)'));
    expect(lentas).toEqual([]);
  });
});
