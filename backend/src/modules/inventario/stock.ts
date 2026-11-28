import { In, type EntityManager } from 'typeorm';
import { ProductoMenu } from '../../entities';
import { fechaLocalISO } from '../../utils/fechas';

/**
 * Stock disponible por producto (diccionario de datos, sección 6):
 *   Σ stock de lotes NO vencidos − Σ unidades de líneas Activas en pedidos Abiertos.
 * La fecha de "hoy" se calcula en la zona horaria del local (no la del servidor MySQL).
 */
export async function stockDisponible(m: EntityManager, idProductos: number[]): Promise<Map<number, number>> {
  const resultado = new Map<number, number>(idProductos.map((id) => [id, 0]));
  if (!idProductos.length) return resultado;
  const hoy = fechaLocalISO();

  const lotes = await m.query(
    `SELECT id_producto AS id, COALESCE(SUM(stock_actual), 0) AS total
       FROM inventario_lote
      WHERE id_producto IN (?) AND (fecha_vencimiento IS NULL OR fecha_vencimiento >= ?)
      GROUP BY id_producto`,
    [idProductos, hoy],
  );
  const reservado = await m.query(
    `SELECT d.id_producto AS id, COALESCE(SUM(d.cantidad), 0) AS total
       FROM pedido p
       JOIN comanda c ON c.id_pedido = p.id_pedido
       JOIN detalle_pedido d ON d.id_comanda = c.id_comanda
      WHERE p.estado_pedido = 'Abierto' AND d.estado = 'Activo' AND d.id_producto IN (?)
      GROUP BY d.id_producto`,
    [idProductos],
  );
  for (const f of lotes) resultado.set(Number(f.id), Number(f.total));
  for (const f of reservado)
    resultado.set(Number(f.id), (resultado.get(Number(f.id)) ?? 0) - Number(f.total));
  return resultado;
}

/**
 * Bloquea las filas de los productos hasta el fin de la transacción. Serializa los envíos
 * simultáneos del mismo producto para que dos garzones no reserven el mismo stock.
 */
export async function bloquearProductos(m: EntityManager, idProductos: number[]): Promise<ProductoMenu[]> {
  if (!idProductos.length) return [];
  await m.find(ProductoMenu, { where: { idProducto: In(idProductos) }, lock: { mode: 'pessimistic_write' } });
  return m.find(ProductoMenu, { where: { idProducto: In(idProductos) }, relations: { categoria: true } });
}
