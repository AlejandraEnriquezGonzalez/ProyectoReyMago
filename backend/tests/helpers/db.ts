import { AppDataSource } from '../../src/config/data-source';
import { seedBase } from '../../src/seeds/base';

/** Recrea el esquema de rey_mago_test desde las migraciones y carga los datos base. */
export async function prepararBaseDeDatos() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  if (!AppDataSource.options.database?.toString().endsWith('_test')) {
    throw new Error('Las pruebas solo pueden correr contra una base *_test');
  }
  await AppDataSource.dropDatabase();
  await AppDataSource.runMigrations();
  await AppDataSource.transaction((m) => seedBase(m));
  return AppDataSource;
}

export async function cerrarBaseDeDatos() {
  if (AppDataSource.isInitialized) await AppDataSource.destroy();
}
