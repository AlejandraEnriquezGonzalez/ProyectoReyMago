import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { HttpError } from '../utils/http-error';

/** Valida y normaliza req.body con un esquema zod; si falla, el errorHandler responde 400. */
export function validarBody(schema: ZodType): RequestHandler {
  return (req, _res, next) => {
    req.body = schema.parse(req.body ?? {});
    next();
  };
}

/** Convierte un parámetro de ruta en entero positivo o lanza 400. */
export function idParam(valor: string | string[] | undefined): number {
  const id = Number(valor);
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(400, 'Identificador inválido');
  return id;
}
