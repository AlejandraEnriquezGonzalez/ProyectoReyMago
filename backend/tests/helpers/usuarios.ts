import { AppDataSource } from '../../src/config/data-source';
import { hashPassword } from '../../src/auth/password';
import { Rol, Usuario, type NombreRol } from '../../src/entities';
import { calcularDv, formatearRut } from '../../src/utils/rut';

let correlativo = 20_000_000;

/** Crea un usuario de prueba con el rol indicado y devuelve sus credenciales. */
export async function crearUsuarioPrueba(rol: NombreRol, password = 'Prueba123') {
  const cuerpo = String(correlativo++);
  const email = `${rol.toLowerCase().replace(/\s+/g, '').normalize('NFD').replace(/[̀-ͯ]/g, '')}${cuerpo}@test.cl`;
  const { idRol } = await AppDataSource.getRepository(Rol).findOneByOrFail({ nombreRol: rol });
  const u = await AppDataSource.getRepository(Usuario).save({
    idRol,
    rut: formatearRut(cuerpo + calcularDv(cuerpo)),
    nombre: `${rol} de prueba`,
    email,
    contrasena: await hashPassword(password),
  });
  return { idUsuario: u.idUsuario, email, password };
}
