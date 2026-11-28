import { AppDataSource } from '../../config/data-source';
import { Rol, Usuario, type NombreRol } from '../../entities';
import { hashPassword } from '../../auth/password';
import { esDuplicado } from '../../utils/db-errors';
import { HttpError } from '../../utils/http-error';
import type { ActualizarUsuarioDto, CrearUsuarioDto } from './usuarios.schemas';

const repo = () => AppDataSource.getRepository(Usuario);

export interface UsuarioDto {
  idUsuario: number;
  rut: string;
  nombre: string;
  email: string;
  rol: NombreRol;
  estado: boolean;
}

const aDto = (u: Usuario): UsuarioDto => ({
  idUsuario: u.idUsuario,
  rut: u.rut,
  nombre: u.nombre,
  email: u.email,
  rol: u.rol.nombreRol,
  estado: u.estado,
});

export interface FiltrosUsuarios {
  q?: string;
  rol?: string;
  estado?: boolean;
}

export async function listar(f: FiltrosUsuarios = {}): Promise<UsuarioDto[]> {
  const qb = repo().createQueryBuilder('u').innerJoinAndSelect('u.rol', 'rol').orderBy('u.nombre', 'ASC');
  if (f.q) qb.andWhere('(u.nombre LIKE :q OR u.email LIKE :q OR u.rut LIKE :q)', { q: `%${f.q}%` });
  if (f.rol) qb.andWhere('rol.nombreRol = :rol', { rol: f.rol });
  if (f.estado !== undefined) qb.andWhere('u.estado = :estado', { estado: f.estado });
  return (await qb.getMany()).map(aDto);
}

async function buscar(idUsuario: number): Promise<Usuario> {
  const u = await repo().findOne({ where: { idUsuario }, relations: { rol: true } });
  if (!u) throw new HttpError(404, 'Trabajador no encontrado');
  return u;
}

export const obtener = async (idUsuario: number) => aDto(await buscar(idUsuario));

async function idRol(nombreRol: NombreRol): Promise<number> {
  return (await AppDataSource.getRepository(Rol).findOneByOrFail({ nombreRol })).idRol;
}

/** RNF-02: mensajes claros si el RUT o el correo ya pertenecen a otro trabajador. */
async function validarUnicos(datos: { rut?: string; email?: string }, excluirId?: number) {
  const errores: Record<string, string> = {};
  if (datos.rut) {
    const otro = await repo().findOneBy({ rut: datos.rut });
    if (otro && otro.idUsuario !== excluirId) errores.rut = 'Ya existe un trabajador con este RUT';
  }
  if (datos.email) {
    const otro = await repo().findOneBy({ email: datos.email });
    if (otro && otro.idUsuario !== excluirId) errores.email = 'Ya existe un trabajador con este correo';
  }
  if (Object.keys(errores).length) throw new HttpError(409, Object.values(errores).join('. '), errores);
}

/** Respaldo ante carreras: si dos altas simultáneas pasan la validación, el índice único decide. */
function traducirDuplicado(err: unknown): never {
  if (esDuplicado(err)) throw new HttpError(409, 'El RUT o el correo ya están registrados');
  throw err;
}

/** Impide dejar el sistema sin ningún Administrador activo. */
async function asegurarOtroAdminActivo(idUsuario: number) {
  const otros = await repo()
    .createQueryBuilder('u')
    .innerJoin('u.rol', 'rol')
    .where('rol.nombreRol = :r AND u.estado = 1 AND u.idUsuario <> :id', {
      r: 'Administrador',
      id: idUsuario,
    })
    .getCount();
  if (otros === 0) throw new HttpError(409, 'Debe quedar al menos un Administrador activo');
}

export async function crear(dto: CrearUsuarioDto): Promise<UsuarioDto> {
  await validarUnicos(dto);
  const nuevo = await repo()
    .save({
      rut: dto.rut,
      nombre: dto.nombre,
      email: dto.email,
      idRol: await idRol(dto.rol),
      contrasena: await hashPassword(dto.password),
      estado: dto.estado,
    })
    .catch(traducirDuplicado);
  return obtener(nuevo.idUsuario);
}

export async function actualizar(idUsuario: number, dto: ActualizarUsuarioDto, actorId: number) {
  const actual = await buscar(idUsuario);
  await validarUnicos(dto, idUsuario);
  if (dto.rol && dto.rol !== actual.rol.nombreRol && actual.rol.nombreRol === 'Administrador') {
    if (idUsuario === actorId)
      throw new HttpError(409, 'No puedes quitarte el rol de Administrador a ti mismo');
    if (actual.estado) await asegurarOtroAdminActivo(idUsuario);
  }
  const cambios: Partial<Usuario> = {};
  if (dto.rut) cambios.rut = dto.rut;
  if (dto.nombre) cambios.nombre = dto.nombre;
  if (dto.email) cambios.email = dto.email;
  if (dto.rol) cambios.idRol = await idRol(dto.rol);
  await repo().update(idUsuario, cambios).catch(traducirDuplicado);
  return obtener(idUsuario);
}

/** Habilita o deshabilita la cuenta. No se borra: se conserva su historial (RF-14). */
export async function cambiarEstado(idUsuario: number, estado: boolean, actorId: number) {
  const actual = await buscar(idUsuario);
  if (!estado && idUsuario === actorId) throw new HttpError(409, 'No puedes deshabilitar tu propia cuenta');
  if (!estado && actual.estado && actual.rol.nombreRol === 'Administrador')
    await asegurarOtroAdminActivo(idUsuario);
  await repo().update(idUsuario, { estado });
  return obtener(idUsuario);
}

/** El Administrador asigna una nueva contraseña (no hay recuperación por correo). */
export async function restablecerPassword(idUsuario: number, password: string): Promise<void> {
  await buscar(idUsuario);
  await repo().update(idUsuario, { contrasena: await hashPassword(password) });
}

export async function listarRoles(): Promise<NombreRol[]> {
  return (await AppDataSource.getRepository(Rol).find({ order: { idRol: 'ASC' } })).map((r) => r.nombreRol);
}
