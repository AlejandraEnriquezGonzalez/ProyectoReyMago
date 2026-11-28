import type { DataSource, EntityManager } from 'typeorm';
import {
  Caja,
  Categoria,
  Comanda,
  DetallePedido,
  InventarioLote,
  Mesa,
  MovimientoInventario,
  Pedido,
  ProductoMenu,
  Proveedor,
  Rol,
  Usuario,
  Venta,
} from '../../src/entities';
import { cerrarBaseDeDatos, prepararBaseDeDatos } from '../helpers/db';

/** Verifica que la base de datos rechace los datos inválidos por sí misma (UK, FK y CHECK). */

const DUPLICADO = 'ER_DUP_ENTRY';
const CHECK = 'ER_CHECK_CONSTRAINT_VIOLATED';

async function esperarError(promesa: Promise<unknown>, codigo: string) {
  await expect(promesa).rejects.toMatchObject({ driverError: { code: codigo } });
}

let ds: DataSource;
let m: EntityManager;
let garzon: Usuario;
let producto: ProductoMenu;
let lote: InventarioLote;
let proveedor: Proveedor;

beforeAll(async () => {
  ds = await prepararBaseDeDatos();
  m = ds.manager;
  const rol = await m.findOneByOrFail(Rol, { nombreRol: 'Garzón' });
  garzon = await m.save(Usuario, {
    idRol: rol.idRol,
    rut: '12.345.678-5',
    nombre: 'Garzón Prueba',
    email: 'garzon@test.cl',
    contrasena: 'hash',
  });
  const cat = await m.findOneByOrFail(Categoria, { nombreCategoria: 'Empanadas' });
  producto = await m.save(ProductoMenu, {
    nombre: 'Empanada Test',
    idCategoria: cat.idCategoria,
    precioVenta: 2500,
    controlaInventario: true,
    stockMinimo: 5,
  });
  proveedor = await m.findOneByOrFail(Proveedor, {});
  lote = await m.save(InventarioLote, {
    idProducto: producto.idProducto,
    idProveedor: proveedor.idProveedor,
    cantidadInicial: 10,
    stockActual: 10,
    costoUnitario: 900,
    fechaIngreso: new Date(),
    fechaVencimiento: '2099-12-31',
  });
  await m.save(Mesa, { idMesa: 1, ubicacion: 'Salón', capacidadPersonas: 4 });
});

afterAll(cerrarBaseDeDatos);

const nuevoPedido = (datos: Partial<Pedido> = {}) =>
  m.save(Pedido, {
    numeroPedido: 1,
    tipoPedido: 'Mesa',
    idMesa: 1,
    idUsuario: garzon.idUsuario,
    cantidadComensales: 2,
    fechaHoraApertura: new Date(),
    ...datos,
  } as Pedido);

describe('Usuarios (RNF-02)', () => {
  it('rechaza RUT duplicado', async () => {
    await esperarError(
      m.save(Usuario, { ...garzon, idUsuario: undefined, email: 'otro@test.cl' }),
      DUPLICADO,
    );
  });

  it('rechaza correo duplicado', async () => {
    await esperarError(m.save(Usuario, { ...garzon, idUsuario: undefined, rut: '11.222.333-9' }), DUPLICADO);
  });
});

describe('Pedidos', () => {
  it('el número de pedido es único por día, pero se repite en días distintos', async () => {
    await nuevoPedido({ numeroPedido: 50 });
    await esperarError(nuevoPedido({ numeroPedido: 50 }), DUPLICADO);
    const ayer = new Date(Date.now() - 24 * 3600 * 1000);
    await expect(nuevoPedido({ numeroPedido: 50, fechaHoraApertura: ayer })).resolves.toBeDefined();
  });

  it('un pedido de Mesa exige mesa y uno Para Llevar no la admite', async () => {
    await esperarError(nuevoPedido({ numeroPedido: 60, idMesa: null }), CHECK);
    await esperarError(nuevoPedido({ numeroPedido: 61, tipoPedido: 'Para Llevar' }), CHECK);
  });
});

describe('Ventas (RNF-03)', () => {
  it('un pedido genera una sola venta y el total debe cuadrar', async () => {
    const pedido = await nuevoPedido({ numeroPedido: 70 });
    const venta = () => ({
      idPedido: pedido.idPedido,
      subtotalNeto: 2101,
      montoIva: 399,
      propina: 250,
      totalPagado: 2750,
      fechaHoraPago: new Date(),
    });
    await m.insert(Venta, venta());
    await esperarError(m.insert(Venta, venta()), DUPLICADO);

    const otro = await nuevoPedido({ numeroPedido: 71 });
    await esperarError(m.insert(Venta, { ...venta(), idPedido: otro.idPedido, totalPagado: 9999 }), CHECK);
  });
});

describe('Caja', () => {
  it('solo puede haber una caja abierta a la vez', async () => {
    const base = {
      idUsuario: garzon.idUsuario,
      turno: 'Mañana' as const,
      saldoInicial: 50000,
      fechaHora: new Date(),
    };
    const caja = await m.save(Caja, { ...base });
    await esperarError(m.insert(Caja, { ...base }), DUPLICADO);
    await m.update(Caja, caja.idCaja, {
      estado: 'Cerrada',
      saldoContado: 50000,
      fechaHoraCierre: new Date(),
    });
    await expect(m.save(Caja, { ...base, turno: 'Tarde' })).resolves.toBeDefined();
  });
});

describe('Inventario (RNF-09)', () => {
  it('el stock de un lote no puede quedar negativo ni superar la cantidad inicial', async () => {
    await esperarError(m.update(InventarioLote, lote.idLote, { stockActual: -1 }), CHECK);
    await esperarError(m.update(InventarioLote, lote.idLote, { stockActual: 11 }), CHECK);
  });

  it('un producto que controla inventario exige stock mínimo', async () => {
    await esperarError(
      m.save(ProductoMenu, {
        nombre: 'Sin mínimo',
        idCategoria: producto.idCategoria,
        precioVenta: 1000,
        controlaInventario: true,
        stockMinimo: null,
      }),
      CHECK,
    );
  });

  it('el nombre de producto no se repite sin distinguir mayúsculas', async () => {
    await esperarError(
      m.save(ProductoMenu, { nombre: 'EMPANADA TEST', idCategoria: producto.idCategoria, precioVenta: 1000 }),
      DUPLICADO,
    );
  });

  it('valida reglas de los movimientos y evita rebajar dos veces la misma línea del mismo lote', async () => {
    const mov = { idLote: lote.idLote, idUsuario: garzon.idUsuario, fechaHora: new Date() };
    await esperarError(
      m.save(MovimientoInventario, { ...mov, tipoMovimiento: 'Merma', cantidad: -1 }),
      CHECK,
    );
    await esperarError(
      m.save(MovimientoInventario, { ...mov, tipoMovimiento: 'Venta', cantidad: -1 }),
      CHECK,
    );
    await esperarError(
      m.save(MovimientoInventario, { ...mov, tipoMovimiento: 'Ingreso', cantidad: 0 }),
      CHECK,
    );

    const pedido = await nuevoPedido({ numeroPedido: 80 });
    const comanda = await m.save(Comanda, {
      idPedido: pedido.idPedido,
      destino: 'Cocina',
      fechaHoraEnvio: new Date(),
    });
    const detalle = await m.save(DetallePedido, {
      idComanda: comanda.idComanda,
      idProducto: producto.idProducto,
      cantidad: 2,
      precioUnitarioCobrado: 2500,
    });
    const venta = {
      ...mov,
      tipoMovimiento: 'Venta' as const,
      cantidad: -2,
      idDetallePedido: detalle.idDetallePedido,
    };
    await m.insert(MovimientoInventario, { ...venta });
    await esperarError(m.insert(MovimientoInventario, { ...venta }), DUPLICADO);
  });
});

describe('Vista ALERTA_STOCK (diccionario, sección 6)', () => {
  it('existe como vista de MySQL y lista los productos bajo su stock mínimo', async () => {
    const [fila] = await ds.query(
      "SELECT TABLE_TYPE AS tipo FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'alerta_stock'",
    );
    expect(fila.tipo).toBe('VIEW');
    // "Empanada Test" tiene stock mínimo 5. Con 4 en el lote y 2 reservadas en un pedido abierto
    // (de una prueba anterior), el disponible es 2: la vista descuenta lo reservado.
    await m.update(InventarioLote, lote.idLote, { stockActual: 4 });
    const filas = await ds.query('SELECT nombre, stock_disponible FROM alerta_stock');
    expect(filas).toEqual([{ nombre: 'Empanada Test', stock_disponible: '2' }]);
  });
});

describe('PR-NF01 / RNF-01: montos en pesos enteros', () => {
  it('todas las columnas de dinero son enteras en la base (sin decimales ni flotantes)', async () => {
    const columnas: { tabla: string; columna: string; tipo: string }[] = await ds.query(
      `SELECT TABLE_NAME AS tabla, COLUMN_NAME AS columna, DATA_TYPE AS tipo
         FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND COLUMN_NAME REGEXP 'precio|monto|saldo|propina|subtotal|total|costo'`,
    );
    expect(columnas.length).toBeGreaterThanOrEqual(10);
    expect(columnas.filter((c) => c.tipo !== 'int')).toEqual([]);
  });
});

describe('Correlativo diario de pedidos', () => {
  it('existe la fila de CONFIGURACION que serializa la asignación del número', async () => {
    const filas = await ds.query("SELECT clave FROM configuracion WHERE clave = 'candado_numero_pedido'");
    expect(filas).toHaveLength(1);
  });
});
