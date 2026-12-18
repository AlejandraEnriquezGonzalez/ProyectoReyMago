import type { EntityManager } from 'typeorm';
import { InventarioLote } from '../../entities';
import { fechaLocalISO } from '../../utils/fechas';
import { HttpError } from '../../utils/http-error';
import { IVA_RATE, ivaDesde } from '../../utils/money';

/**
 * Costo con el que se compara el precio de venta: el más alto entre los lotes que aún se pueden vender
 * (con stock y sin vencer); si no queda ninguno, el del último lote ingresado.
 */
export async function costoReferencia(m: EntityManager, idProducto: number): Promise<number | null> {
  const vendibles = await m
    .createQueryBuilder(InventarioLote, 'l')
    .select('MAX(l.costoUnitario)', 'costo')
    .where('l.idProducto = :idProducto AND l.stockActual > 0', { idProducto })
    .andWhere('(l.fechaVencimiento IS NULL OR l.fechaVencimiento >= :hoy)', { hoy: fechaLocalISO() })
    .getRawOne<{ costo: number | null }>();
  if (vendibles?.costo != null) return Number(vendibles.costo);

  const ultimo = await m.findOne(InventarioLote, {
    where: { idProducto },
    order: { fechaIngreso: 'DESC', idLote: 'DESC' },
  });
  return ultimo?.costoUnitario ?? null;
}

const pesos = (monto: number) => `$${monto.toLocaleString('es-CL')}`;

/**
 * El precio de venta incluye IVA y el costo de compra es neto, así que se compara el precio sin IVA
 * (igual que el margen de los reportes). Responde 409 para que la pantalla muestre la alerta;
 * quien la acepta reenvía la petición con `confirmarPrecioBajoCosto`.
 */
export function verificarPrecioCubreCosto(precioVenta: number, costo: number, confirmado?: boolean): void {
  const { neto } = ivaDesde(precioVenta);
  if (confirmado || neto > costo) return;

  const precioMinimo = Math.ceil((costo + 0.5) * (1 + IVA_RATE));
  const resultado = neto === costo ? 'no habrá ganancia' : `perderás ${pesos(costo - neto)} por unidad`;
  throw new HttpError(
    409,
    `El precio de venta ${pesos(precioVenta)} (${pesos(neto)} sin IVA) no supera el costo de compra ` +
      `de ${pesos(costo)}: ${resultado}. Para ganar, el precio debe ser al menos ${pesos(precioMinimo)}.`,
    { codigo: 'PRECIO_BAJO_COSTO', costo, precioMinimo },
  );
}
