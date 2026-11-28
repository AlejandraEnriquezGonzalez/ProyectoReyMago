import type { RequestHandler } from 'express';
import { AppDataSource } from '../config/data-source';
import { Usuario } from '../entities';
import { COOKIE_SESION, verificarToken } from '../auth/token';
import { tienePermiso, type Permiso } from '../auth/permisos';
import { HttpError } from '../utils/http-error';

/**
 * Exige sesión válida. Relee el usuario desde la base en cada petición para que
 * desactivar una cuenta o cambiar su rol tenga efecto inmediato.
 */
export const autenticar: RequestHandler = async (req, _res, next) => {
  const token: string | undefined = req.cookies?.[COOKIE_SESION];
  const idUsuario = token ? verificarToken(token) : null;
  if (!idUsuario) throw new HttpError(401, 'Debes iniciar sesión');

  const usuario = await AppDataSource.getRepository(Usuario).findOne({
    where: { idUsuario },
    relations: { rol: true },
  });
  if (!usuario || !usuario.estado) throw new HttpError(401, 'Sesión no válida. Inicia sesión nuevamente');

  req.usuario = {
    idUsuario: usuario.idUsuario,
    nombre: usuario.nombre,
    email: usuario.email,
    rut: usuario.rut,
    rol: usuario.rol.nombreRol,
  };
  next();
};

/** Exige que el rol tenga al menos uno de los permisos indicados (RNF-05). Usar después de autenticar. */
export function requierePermiso(...permisos: Permiso[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.usuario) throw new HttpError(401, 'Debes iniciar sesión');
    if (!permisos.some((p) => tienePermiso(req.usuario!.rol, p))) {
      throw new HttpError(403, 'No tienes permiso para realizar esta acción');
    }
    next();
  };
}
