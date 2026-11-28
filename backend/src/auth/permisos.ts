import type { NombreRol } from '../entities';

/**
 * Matriz de permisos (docs/permisos.md). Cada acción indica qué roles pueden realizarla.
 * Las restricciones "solo sus mesas" del Garzón se validan dentro de cada servicio.
 */
export const PERMISOS = {
  'usuarios:gestionar': ['Administrador'],
  'menu:gestionar': ['Administrador'],
  'menu:ver': ['Administrador', 'Jefe de Local', 'Cajero', 'Garzón'],
  'mesas:ver': ['Administrador', 'Jefe de Local', 'Cajero', 'Garzón'],
  'mesas:gestionar': ['Administrador', 'Jefe de Local'],
  'pedidos:mesa': ['Administrador', 'Jefe de Local', 'Cajero', 'Garzón'],
  'pedidos:llevar': ['Administrador', 'Cajero'],
  'pedidos:anular-enviado': ['Administrador', 'Jefe de Local', 'Cajero'],
  'comandas:entregar': ['Administrador', 'Jefe de Local', 'Cajero', 'Garzón'],
  'caja:gestionar': ['Administrador', 'Cajero'],
  'ventas:cobrar': ['Administrador', 'Cajero', 'Garzón'],
  'inventario:gestionar': ['Administrador', 'Jefe de Local'],
  'inventario:merma': ['Administrador', 'Jefe de Local', 'Cajero', 'Garzón'],
  'reportes:ver': ['Administrador', 'Jefe de Local'],
} as const satisfies Record<string, readonly NombreRol[]>;

export type Permiso = keyof typeof PERMISOS;

export function tienePermiso(rol: NombreRol, permiso: Permiso): boolean {
  return (PERMISOS[permiso] as readonly NombreRol[]).includes(rol);
}

export function permisosDeRol(rol: NombreRol): Permiso[] {
  return (Object.keys(PERMISOS) as Permiso[]).filter((p) => tienePermiso(rol, p));
}
