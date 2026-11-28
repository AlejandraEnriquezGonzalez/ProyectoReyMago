import type { EntityManager } from 'typeorm';
import { InventarioLote, MovimientoInventario } from '../../entities';
import { fechaLocalISO } from '../../utils/fechas';

export interface Faltante {
  idDetallePedido: number;
  idProducto: number;
  producto: string;
  cantidad: number;
}

/**
 * RF-08: lotes disponibles de un producto en orden FEFO, bloqueados hasta el fin de la transacción:
 *  1. Solo lotes con stock y NO vencidos (vencimiento >= hoy, en hora local).
 *  2. Primero el que vence antes; los que no vencen van al final.
 *  3. Si vencen el mismo día, primero el registrado antes.
 */
export async function lotesFefo(m: EntityManager, idProducto: number): Promise<InventarioLote[]> {
  return m
    .createQueryBuilder(InventarioLote, 'l')
    .where('l.idProducto = :idProducto AND l.stockActual > 0', { idProducto })
    .andWhere('(l.fechaVencimiento IS NULL OR l.fechaVencimiento >= :hoy)', { hoy: fechaLocalISO() })
    .orderBy('CASE WHEN l.fechaVencimiento IS NULL THEN 1 ELSE 0 END', 'ASC')
    .addOrderBy('l.fechaVencimiento', 'ASC')
    .addOrderBy('l.fechaIngreso', 'ASC')
    .addOrderBy('l.idLote', 'ASC')
    .setLock('pessimistic_write')
    .getMany();
}

/**
 * RF-10: descuenta `cantidad` unidades de una línea vendida recorriendo los lotes en orden FEFO.
 * Registra un movimiento de tipo Venta por cada lote usado (RF-11). Nunca deja stock negativo:
 * si no alcanza, devuelve la cantidad que faltó para que Administración la regularice.
 */
export async function descontarFefo(
  m: EntityManager,
  linea: { idDetallePedido: number; idProducto: number; cantidad: number },
  idUsuario: number,
  fecha: Date,
): Promise<number> {
  let restante = linea.cantidad;
  for (const lote of await lotesFefo(m, linea.idProducto)) {
    if (restante === 0) break;
    const usar = Math.min(restante, lote.stockActual);
    await m.update(InventarioLote, lote.idLote, { stockActual: lote.stockActual - usar });
    await m.insert(MovimientoInventario, {
      idLote: lote.idLote,
      idDetallePedido: linea.idDetallePedido,
      idUsuario,
      tipoMovimiento: 'Venta',
      motivo: 'Venta',
      cantidad: -usar,
      fechaHora: fecha,
    });
    restante -= usar;
  }
  return restante;
}
