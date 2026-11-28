// Punto de entrada: npm start (o npm run prueba para imprimir un ticket de prueba en cada impresora).
import { crearApi } from './api.js';
import { leerConfig } from './config.js';
import { imprimir, iniciar } from './agente.js';

let config;
try {
  config = leerConfig();
} catch (err) {
  console.error(`Configuración inválida: ${err.message}. Revisa el archivo .env (ver .env.example).`);
  process.exit(1);
}

if (process.argv.includes('--prueba')) {
  for (const destino of Object.keys(config.impresoras)) {
    const contenido = {
      tipo: 'Comanda', destino, reimpresion: false, numeroPedido: 0, tipoPedido: 'Mesa', mesa: 0,
      responsable: 'Prueba de impresión', vinculadoCaja: false, fechaHora: new Date().toISOString(),
      items: [{ cantidad: 1, producto: 'Ticket de prueba: áéíóú ñ ¿¡' }], observacion: 'Si lees esto, la impresora funciona', motivo: null,
    };
    try {
      const r = await imprimir({ idTrabajo: 0, destino, contenido }, config);
      console.log(`✔ ${destino}: prueba enviada${r ? ` (${r})` : ''}`);
    } catch (err) {
      console.error(`✖ ${destino}: ${err.message}`);
      process.exitCode = 1;
    }
  }
} else {
  const modos = Object.entries(config.impresoras).map(([d, i]) => `${d}=${i.modo}${i.host ? `@${i.host}:${i.puerto}` : i.nombre ? `"${i.nombre}"` : ''}`);
  console.log(`Agente de impresión Rey Mago iniciado · API ${config.apiUrl} · ${modos.join(' · ')}`);
  const detener = iniciar({ api: crearApi(config), config });
  for (const senal of ['SIGINT', 'SIGTERM']) {
    process.on(senal, () => {
      console.log('Deteniendo agente…');
      detener();
      process.exit(0);
    });
  }
}
