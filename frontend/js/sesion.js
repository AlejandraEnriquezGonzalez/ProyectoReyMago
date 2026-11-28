import { api } from './api.js';

/** Página de inicio de cada rol. */
const INICIO_POR_ROL = {
  Administrador: '/pages/mesas.html',
  'Jefe de Local': '/pages/mesas.html',
  Garzón: '/pages/mesas.html',
  Cajero: '/pages/caja.html',
  Cocina: '/pages/estacion.html',
  Barra: '/pages/estacion.html',
};

let usuarioActual = null;

/** Obtiene el usuario de la sesión (o redirige al login si no hay sesión). */
export async function obtenerSesion() {
  if (!usuarioActual) usuarioActual = await api.get('/auth/me');
  return usuarioActual;
}

export const tienePermiso = (usuario, permiso) => usuario.permisos.includes(permiso);

export function paginaInicio(usuario) {
  return INICIO_POR_ROL[usuario.rol] ?? '/pages/perfil.html';
}

export async function cerrarSesion() {
  await api.post('/auth/logout').catch(() => {});
  usuarioActual = null;
  location.href = '/pages/login.html';
}
