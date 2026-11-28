import 'reflect-metadata';
import { env } from './config/env';
import { AppDataSource } from './config/data-source';
import { createApp } from './app';
import { fechaLocalISO } from './utils/fechas';

/**
 * La vista ALERTA_STOCK usa CURDATE(): la sesión MySQL debe estar en la hora del local.
 * Si no coincide (por ejemplo, RDS en UTC), se avisa en el log al arrancar.
 */
async function revisarZonaHoraria() {
  const [fila] = await AppDataSource.query(
    'SELECT DATE_FORMAT(NOW(), "%Y-%m-%d %H") AS ahora, @@session.time_zone AS zona',
  );
  const local = new Date();
  const esperado = `${fechaLocalISO()} ${String(local.getHours()).padStart(2, '0')}`;
  if (fila.ahora !== esperado) {
    console.warn(
      `AVISO: la hora de MySQL (${fila.ahora}h, time_zone=${fila.zona}) no coincide con la del local ` +
        `(${esperado}h, ${env.TZ}). Configura time_zone = ${env.TZ} en MySQL (en RDS: grupo de parámetros).`,
    );
  }
}

async function main() {
  await AppDataSource.initialize();
  console.log(`Base de datos conectada (${env.DB_NAME})`);
  await revisarZonaHoraria();
  const servidor = createApp().listen(env.PORT, () => {
    console.log(`Rey Mago POS escuchando en http://localhost:${env.PORT}`);
  });

  // Apagado ordenado (AWS envía SIGTERM al reemplazar o detener la instancia o el contenedor).
  const apagar = (senal: string) => {
    console.log(`${senal} recibido: cerrando el servidor`);
    servidor.close(async () => {
      await AppDataSource.destroy();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => apagar('SIGTERM'));
  process.on('SIGINT', () => apagar('SIGINT'));
}

main().catch((err) => {
  console.error('No se pudo iniciar el servidor:', err);
  process.exit(1);
});
