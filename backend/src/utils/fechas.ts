/**
 * El servidor trabaja en la zona horaria del local (TZ=America/Santiago, ver config/env.ts)
 * y MySQL guarda las fechas con la hora local, para que los reportes por día/hora sean directos.
 */

/** Fecha local en formato YYYY-MM-DD (base del correlativo diario de pedidos). */
export function fechaLocalISO(fecha: Date = new Date()): string {
  const y = fecha.getFullYear();
  const m = String(fecha.getMonth() + 1).padStart(2, '0');
  const d = String(fecha.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Suma días a una fecha YYYY-MM-DD y devuelve otra YYYY-MM-DD. */
export function sumarDias(fechaISO: string, dias: number): string {
  const [y, m, d] = fechaISO.split('-').map(Number);
  return fechaLocalISO(new Date(y, m - 1, d + dias));
}
