import { QueryFailedError } from 'typeorm';

/** true si el error es una violación de índice único de MySQL (opcionalmente de una columna/índice dado). */
export function esDuplicado(err: unknown, contiene?: string): boolean {
  if (!(err instanceof QueryFailedError)) return false;
  const driver = err.driverError as { code?: string; sqlMessage?: string };
  return driver.code === 'ER_DUP_ENTRY' && (!contiene || (driver.sqlMessage ?? '').includes(contiene));
}
