import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env';
import { COOKIE_SESION, firmarToken, opcionesCookie } from '../../auth/token';
import { autenticar } from '../../middlewares/auth';
import { validarBody } from '../../middlewares/validar';
import { cambiarPasswordSchema, loginSchema } from './auth.schemas';
import * as auth from './auth.service';

export const authRouter = Router();

// Frena ataques de fuerza bruta: 10 intentos fallidos por IP cada 15 minutos.
const limiteLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  skip: () => env.NODE_ENV === 'test',
  message: { error: 'Demasiados intentos de inicio de sesión. Espera unos minutos e inténtalo de nuevo' },
});

/** POST /api/auth/login — inicia sesión y deja el token en una cookie httpOnly. */
authRouter.post('/login', limiteLogin, validarBody(loginSchema), async (req, res) => {
  const usuario = await auth.login(req.body.email, req.body.password);
  res.cookie(COOKIE_SESION, firmarToken(usuario.idUsuario), opcionesCookie());
  res.json(auth.perfil(usuario));
});

/** POST /api/auth/logout — cierra la sesión. */
authRouter.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE_SESION, opcionesCookie());
  res.status(204).end();
});

/** GET /api/auth/me — usuario actual con su rol y permisos. */
authRouter.get('/me', autenticar, (req, res) => {
  res.json(auth.perfil(req.usuario!));
});

/** PUT /api/auth/password — el usuario cambia su propia contraseña. */
authRouter.put('/password', autenticar, validarBody(cambiarPasswordSchema), async (req, res) => {
  await auth.cambiarPassword(req.usuario!.idUsuario, req.body.passwordActual, req.body.passwordNueva);
  res.status(204).end();
});
