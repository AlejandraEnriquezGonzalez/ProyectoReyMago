import type { EntityManager } from 'typeorm';
import { hashPassword } from '../auth/password';
import { env } from '../config/env';
import { Categoria, Proveedor, ROLES, Rol, Usuario, type Destino } from '../entities';
import { formatearRut } from '../utils/rut';

/** Categorías iniciales y su impresora destino (tomadas del prototipo). */
export const CATEGORIAS_BASE: { nombre: string; impresora: Destino }[] = [
  { nombre: 'Empanadas', impresora: 'Cocina' },
  { nombre: 'Bebidas y Jugos', impresora: 'Barra' },
  { nombre: 'Cafetería', impresora: 'Barra' },
];

export const PROVEEDOR_GENERICO = 'Proveedor genérico';

/** Datos mínimos para operar: roles, administrador inicial, categorías y proveedor genérico. Idempotente. */
export async function seedBase(m: EntityManager): Promise<void> {
  for (const nombreRol of ROLES) {
    if (!(await m.findOneBy(Rol, { nombreRol }))) await m.save(Rol, { nombreRol });
  }
  console.log(`✔ Roles: ${ROLES.join(', ')}`);

  for (const c of CATEGORIAS_BASE) {
    if (!(await m.findOneBy(Categoria, { nombreCategoria: c.nombre }))) {
      await m.save(Categoria, { nombreCategoria: c.nombre, impresoraDestino: c.impresora });
    }
  }
  console.log('✔ Categorías base');

  if (!(await m.findOneBy(Proveedor, { nombreProveedor: PROVEEDOR_GENERICO }))) {
    await m.save(Proveedor, { nombreProveedor: PROVEEDOR_GENERICO });
  }
  console.log('✔ Proveedor genérico');

  const email = env.SEED_ADMIN_EMAIL;
  const password = env.SEED_ADMIN_PASSWORD;
  if (!email || !password || !env.SEED_ADMIN_RUT) {
    console.warn('⚠ SEED_ADMIN_* no configurado: no se creó el administrador inicial');
    return;
  }
  if (await m.findOneBy(Usuario, { email })) {
    console.log(`✔ Administrador ya existe (${email})`);
    return;
  }
  const rolAdmin = await m.findOneByOrFail(Rol, { nombreRol: 'Administrador' });
  await m.save(Usuario, {
    idRol: rolAdmin.idRol,
    rut: formatearRut(env.SEED_ADMIN_RUT),
    nombre: env.SEED_ADMIN_NOMBRE ?? 'Administrador',
    email,
    contrasena: await hashPassword(password),
    estado: true,
  });
  console.log(`✔ Administrador inicial creado (${email}). Cambia la contraseña después del primer ingreso.`);
}
