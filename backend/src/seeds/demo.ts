import type { EntityManager } from 'typeorm';
import {
  Categoria,
  InventarioLote,
  Mesa,
  MovimientoInventario,
  ProductoMenu,
  Proveedor,
  Rol,
  Usuario,
  type NombreRol,
} from '../entities';
import { fechaLocalISO, sumarDias } from '../utils/fechas';
import { calcularDv, formatearRut } from '../utils/rut';
import { hashPassword } from '../auth/password';
import { PROVEEDOR_GENERICO } from './base';

/**
 * Datos de ejemplo SOLO para desarrollo y pruebas (basados en el prototipo).
 * Contraseña de todos los usuarios demo: Demo.1234
 */
export const PASSWORD_DEMO = 'Demo.1234';

const USUARIOS_DEMO: { cuerpoRut: string; nombre: string; email: string; rol: NombreRol }[] = [
  { cuerpoRut: '15666777', nombre: 'Valentina Soto', email: 'caja@reymago.cl', rol: 'Cajero' },
  { cuerpoRut: '9876543', nombre: 'Camila Reyes', email: 'camila@reymago.cl', rol: 'Garzón' },
  { cuerpoRut: '11222333', nombre: 'Jorge Pérez', email: 'jorge@reymago.cl', rol: 'Garzón' },
  { cuerpoRut: '18333444', nombre: 'Matías Vera', email: 'jefe@reymago.cl', rol: 'Jefe de Local' },
];

// [nombre, categoría, precio con IVA, controla inventario, stock mínimo]
const PRODUCTOS_DEMO: [string, string, number, boolean, number | null][] = [
  ['Empanada de Queso', 'Empanadas', 2200, true, 10],
  ['Empanada de Pino (Carne)', 'Empanadas', 2500, true, 10],
  ['Empanada Napolitana (Jamón y Queso)', 'Empanadas', 2600, true, 8],
  ['Empanada de Camarón Queso', 'Empanadas', 2900, true, 6],
  ['Empanada Vegana (Soya y Verduras)', 'Empanadas', 2400, true, 6],
  ['Coca-Cola lata 350cc', 'Bebidas y Jugos', 1500, true, 12],
  ['Coca-Cola Zero lata 350cc', 'Bebidas y Jugos', 1500, true, 12],
  ['Sprite lata 350cc', 'Bebidas y Jugos', 1500, true, 12],
  ['Fanta lata 350cc', 'Bebidas y Jugos', 1500, true, 12],
  ['Agua Mineral', 'Bebidas y Jugos', 1500, true, 12],
  ['Jugo Natural', 'Bebidas y Jugos', 2200, false, null],
  ['Limonada Natural', 'Bebidas y Jugos', 2300, false, null],
  ['Café Americano', 'Cafetería', 1800, false, null],
  ['Café con Leche', 'Cafetería', 2200, false, null],
  ['Capuccino', 'Cafetería', 2500, false, null],
  ['Té e Infusiones', 'Cafetería', 1500, false, null],
];

// [número de mesa, ubicación, capacidad]
const MESAS_DEMO: [number, string, number][] = [
  [1, 'Salón principal', 4],
  [2, 'Salón principal', 6],
  [3, 'Salón principal', 2],
  [4, 'Salón principal', 4],
  [5, 'Salón principal', 4],
  [6, 'Salón principal', 8],
  [7, 'Terraza', 2],
  [8, 'Terraza', 4],
  [9, 'Terraza', 6],
  [10, 'Terraza', 4],
];

export async function seedDemo(m: EntityManager): Promise<void> {
  const hash = await hashPassword(PASSWORD_DEMO);
  for (const u of USUARIOS_DEMO) {
    if (await m.findOneBy(Usuario, { email: u.email })) continue;
    const rol = await m.findOneByOrFail(Rol, { nombreRol: u.rol });
    await m.save(Usuario, {
      idRol: rol.idRol,
      rut: formatearRut(u.cuerpoRut + calcularDv(u.cuerpoRut)),
      nombre: u.nombre,
      email: u.email,
      contrasena: hash,
      estado: true,
    });
  }
  console.log(`✔ Usuarios demo (contraseña ${PASSWORD_DEMO})`);

  for (const [nombre, cat, precio, controla, minimo] of PRODUCTOS_DEMO) {
    if (await m.findOneBy(ProductoMenu, { nombre })) continue;
    const categoria = await m.findOneByOrFail(Categoria, { nombreCategoria: cat });
    await m.save(ProductoMenu, {
      nombre,
      idCategoria: categoria.idCategoria,
      precioVenta: precio,
      controlaInventario: controla,
      stockMinimo: minimo,
      disponibilidad: true,
    });
  }
  console.log('✔ Productos demo');

  for (const [idMesa, ubicacion, capacidadPersonas] of MESAS_DEMO) {
    if (!(await m.findOneBy(Mesa, { idMesa }))) {
      await m.save(Mesa, { idMesa, ubicacion, capacidadPersonas, estado: 'Disponible' });
    }
  }
  console.log('✔ Mesas demo');

  if ((await m.count(InventarioLote)) > 0) {
    console.log('✔ Lotes demo ya existen');
    return;
  }
  // Dos lotes por producto inventariable con vencimientos distintos, útil para probar FEFO.
  const admin = await m.findOneOrFail(Usuario, {
    where: { rol: { nombreRol: 'Administrador' } },
    relations: { rol: true },
  });
  const proveedor = await m.findOneByOrFail(Proveedor, { nombreProveedor: PROVEEDOR_GENERICO });
  const hoy = fechaLocalISO();
  const ahora = new Date();
  const inventariables = await m.findBy(ProductoMenu, { controlaInventario: true });
  for (const p of inventariables) {
    const esEmpanada = p.nombre.startsWith('Empanada');
    const lotes = esEmpanada
      ? [
          { cantidad: 20, vence: sumarDias(hoy, 3), costo: 900 },
          { cantidad: 30, vence: sumarDias(hoy, 7), costo: 950 },
        ]
      : [
          { cantidad: 24, vence: sumarDias(hoy, 60), costo: 600 },
          { cantidad: 24, vence: sumarDias(hoy, 120), costo: 620 },
        ];
    for (const l of lotes) {
      const lote = await m.save(InventarioLote, {
        idProducto: p.idProducto,
        idProveedor: proveedor.idProveedor,
        nroDocumentoCompra: 'DEMO',
        cantidadInicial: l.cantidad,
        stockActual: l.cantidad,
        costoUnitario: l.costo,
        fechaIngreso: ahora,
        fechaVencimiento: l.vence,
      });
      await m.save(MovimientoInventario, {
        idLote: lote.idLote,
        idUsuario: admin.idUsuario,
        tipoMovimiento: 'Ingreso',
        cantidad: l.cantidad,
        fechaHora: ahora,
        observacion: 'Carga inicial de datos demo',
      });
    }
  }
  console.log('✔ Lotes demo con movimientos de ingreso');
}
