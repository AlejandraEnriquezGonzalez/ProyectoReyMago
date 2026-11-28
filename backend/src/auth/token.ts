import jwt, { type SignOptions } from 'jsonwebtoken';
import type { CookieOptions } from 'express';
import { env } from '../config/env';

export const COOKIE_SESION = 'rm_sesion';

interface PayloadSesion {
  sub: string;
}

export function firmarToken(idUsuario: number): string {
  return jwt.sign({ sub: String(idUsuario) } satisfies PayloadSesion, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
    algorithm: 'HS256',
  });
}

/** Devuelve el id de usuario del token o null si es inválido/expirado. */
export function verificarToken(token: string): number | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }) as PayloadSesion;
    const id = Number(payload.sub);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

/** Cookie httpOnly: el JavaScript del navegador no puede leer el token (protege ante XSS). */
export function opcionesCookie(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'strict', // el frontend se sirve desde el mismo origen: bloquea CSRF
    secure: env.NODE_ENV === 'production',
    path: '/',
  };
}
