// Se ejecuta antes de cada archivo de prueba: fuerza la base de datos de test.
process.env.NODE_ENV = 'test';
process.env.DB_NAME = process.env.DB_NAME_TEST ?? 'rey_mago_test';
process.env.SEED_ADMIN_EMAIL ??= 'admin@reymago.cl';
process.env.SEED_ADMIN_PASSWORD ??= 'Cambiar.123';
process.env.SEED_ADMIN_RUT ??= '11.111.111-1';
