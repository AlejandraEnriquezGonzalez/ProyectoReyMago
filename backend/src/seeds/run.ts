import 'reflect-metadata';
import { env } from '../config/env';
import { AppDataSource } from '../config/data-source';
import { seedBase } from './base';
import { seedDemo } from './demo';

/**
 * Uso:
 *   npm run seed            → datos base (roles, admin, categorías, proveedor genérico)
 *   npm run seed -- --demo  → además usuarios, productos, mesas y lotes de ejemplo (no en producción)
 */
async function main() {
  const demo = process.argv.includes('--demo');
  if (demo && env.NODE_ENV === 'production') {
    throw new Error('Los datos demo no se pueden cargar en producción');
  }
  await AppDataSource.initialize();
  await AppDataSource.transaction(async (m) => {
    await seedBase(m);
    if (demo) await seedDemo(m);
  });
  await AppDataSource.destroy();
  console.log('Seed completado.');
}

main().catch(async (err) => {
  console.error('Error en el seed:', err);
  if (AppDataSource.isInitialized) await AppDataSource.destroy();
  process.exit(1);
});
