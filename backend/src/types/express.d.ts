import type { NombreRol } from '../entities/enums';

export interface UsuarioSesion {
  idUsuario: number;
  nombre: string;
  email: string;
  rut: string;
  rol: NombreRol;
}

declare global {
  namespace Express {
    interface Request {
      /** Usuario autenticado (lo agrega el middleware autenticar). */
      usuario?: UsuarioSesion;
    }
  }
}
