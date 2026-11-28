import { AppDataSource } from '../../config/data-source';
import { Usuario } from '../../entities';
import { compararPassword, hashPassword } from '../../auth/password';
import { permisosDeRol } from '../../auth/permisos';
import type { UsuarioSesion } from '../../types/express';
import { HttpError } from '../../utils/http-error';

const repo = () => AppDataSource.getRepository(Usuario);

// Hash ficticio para comparar aunque el correo no exista: iguala tiempos y evita revelar qué correos existen.
const HASH_FICTICIO = '$2b$12$roeKyEo/yO0BdYjZSycmju5UxH.ixIkhj7QaZJDOcq.ROyYTr1AV2';

export function perfil(u: UsuarioSesion) {
  return { ...u, permisos: permisosDeRol(u.rol) };
}

/** RF-01: valida correo y contraseña; solo usuarios activos pueden entrar. */
export async function login(email: string, password: string): Promise<UsuarioSesion> {
  const usuario = await repo()
    .createQueryBuilder('u')
    .addSelect('u.contrasena')
    .innerJoinAndSelect('u.rol', 'rol')
    .where('u.email = :email', { email })
    .getOne();

  const ok = await compararPassword(password, usuario?.contrasena ?? HASH_FICTICIO);
  if (!usuario || !ok) throw new HttpError(401, 'Correo o contraseña incorrectos');
  if (!usuario.estado) throw new HttpError(403, 'Tu cuenta está deshabilitada. Contacta al administrador');

  return {
    idUsuario: usuario.idUsuario,
    nombre: usuario.nombre,
    email: usuario.email,
    rut: usuario.rut,
    rol: usuario.rol.nombreRol,
  };
}

/** Cambio de contraseña por el propio usuario (exige la actual). */
export async function cambiarPassword(idUsuario: number, actual: string, nueva: string): Promise<void> {
  const usuario = await repo()
    .createQueryBuilder('u')
    .addSelect('u.contrasena')
    .where('u.idUsuario = :idUsuario', { idUsuario })
    .getOneOrFail();
  if (!(await compararPassword(actual, usuario.contrasena))) {
    throw new HttpError(400, 'La contraseña actual no es correcta');
  }
  await repo().update(idUsuario, { contrasena: await hashPassword(nueva) });
}
