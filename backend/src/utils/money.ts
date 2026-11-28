/**
 * Montos en pesos chilenos: siempre enteros (RNF-01).
 * Los precios de la carta YA incluyen IVA (RF-06): el IVA se desglosa, no se suma.
 */
export const IVA_RATE = 0.19;
export const PROPINA_SUGERIDA_PCT = 10;

export function assertEntero(valor: number, campo = 'monto'): void {
  if (!Number.isSafeInteger(valor)) {
    throw new RangeError(`${campo} debe ser un número entero de pesos`);
  }
}

export interface DesgloseIva {
  bruto: number;
  neto: number;
  iva: number;
}

/** Desglosa el IVA contenido en un monto bruto (con IVA). neto + iva === bruto siempre. */
export function ivaDesde(bruto: number): DesgloseIva {
  assertEntero(bruto, 'bruto');
  const neto = Math.round(bruto / (1 + IVA_RATE));
  return { bruto, neto, iva: bruto - neto };
}

/** Propina calculada sobre el consumo con IVA (lo que ve el cliente). */
export function propinaSugerida(bruto: number, porcentaje = PROPINA_SUGERIDA_PCT): number {
  assertEntero(bruto, 'bruto');
  if (porcentaje < 0) throw new RangeError('El porcentaje de propina no puede ser negativo');
  return Math.round((bruto * porcentaje) / 100);
}
