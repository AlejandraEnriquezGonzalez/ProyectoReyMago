import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { env } from '../config/env';
import { HttpError } from '../utils/http-error';

/** Autentica al agente de impresión con la clave compartida (cabecera X-Agente-Clave). */
export const autenticarAgente: RequestHandler = (req, _res, next) => {
  const recibida = Buffer.from(String(req.get('x-agente-clave') ?? ''));
  const esperada = Buffer.from(env.PRINT_AGENT_API_KEY);
  if (recibida.length !== esperada.length || !timingSafeEqual(recibida, esperada)) {
    throw new HttpError(401, 'Clave del agente de impresión inválida');
  }
  next();
};
