import { AppDataSource } from '../../src/config/data-source';
import { Categoria, InventarioLote, Mesa, ProductoMenu, Proveedor } from '../../src/entities';
import { fechaLocalISO, sumarDias } from '../../src/utils/fechas';

/** Crea productos de prueba (uno de Cocina con inventario y uno de Barra sin inventario) y mesas. */
export async function crearCatalogoPrueba() {
  const m = AppDataSource.manager;
  const cocina = await m.findOneByOrFail(Categoria, { nombreCategoria: 'Empanadas' });
  const barra = await m.findOneByOrFail(Categoria, { nombreCategoria: 'Cafetería' });
  const proveedor = await m.findOneByOrFail(Proveedor, {});

  const empanada = await m.save(ProductoMenu, {
    nombre: 'Empanada de Pino',
    idCategoria: cocina.idCategoria,
    precioVenta: 2500,
    controlaInventario: true,
    stockMinimo: 2,
  });
  const cafe = await m.save(ProductoMenu, {
    nombre: 'Café Americano',
    idCategoria: barra.idCategoria,
    precioVenta: 1800,
  });
  const agotable = await m.save(ProductoMenu, {
    nombre: 'Empanada Camarón',
    idCategoria: cocina.idCategoria,
    precioVenta: 2900,
    controlaInventario: true,
    stockMinimo: 1,
  });

  const hoy = fechaLocalISO();
  const lote = (idProducto: number, cantidad: number, vence: string | null) =>
    m.save(InventarioLote, {
      idProducto,
      idProveedor: proveedor.idProveedor,
      cantidadInicial: cantidad,
      stockActual: cantidad,
      costoUnitario: 900,
      fechaIngreso: new Date(Date.now() - 5 * 86400000),
      fechaVencimiento: vence,
    });
  await lote(empanada.idProducto, 50, sumarDias(hoy, 10));
  await lote(agotable.idProducto, 5, sumarDias(hoy, 3));
  await lote(agotable.idProducto, 10, sumarDias(hoy, -1)); // vencido: no cuenta como disponible

  for (const [idMesa, capacidadPersonas] of [
    [1, 4],
    [2, 2],
    [3, 6],
    [4, 4],
  ]) {
    await m.save(Mesa, { idMesa, ubicacion: 'Salón', capacidadPersonas });
  }
  return { empanada, cafe, agotable };
}
