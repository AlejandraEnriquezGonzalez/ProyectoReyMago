// Bucle del agente: consulta la cola, imprime en orden de llegada y confirma cada trabajo.
import { aEscPos } from './escpos.js';
import { enviarArchivo, enviarRed, enviarSistema } from './impresoras.js';
import { armarTicket, aTexto } from './ticket.js';

const log = (...args) => console.log(new Date().toLocaleString('es-CL'), ...args);

/** Imprime un trabajo con la impresora configurada para su destino. */
export async function imprimir(trabajo, config) {
  const impresora = config.impresoras[trabajo.destino];
  if (!impresora) throw new Error(`No hay impresora configurada para ${trabajo.destino}`);
  const lineas = armarTicket(trabajo.contenido, { ancho: config.ancho, zonaHoraria: config.zonaHoraria });
  if (impresora.modo === 'red') return enviarRed(aEscPos(lineas), impresora);
  if (impresora.modo === 'sistema') return enviarSistema(aEscPos(lineas), impresora);
  return enviarArchivo(aTexto(lineas), { salidaDir: config.salidaDir, destino: trabajo.destino, idTrabajo: trabajo.idTrabajo });
}

/** Procesa los trabajos pendientes de un destino. Si uno falla, se reporta y se sigue con el resto. */
export async function procesarDestino(destino, { api, config, imprimirFn = imprimir }) {
  const trabajos = await api.trabajos(destino);
  let impresos = 0;
  for (const t of trabajos) {
    try {
      await imprimirFn(t, config);
      await api.impreso(t.idTrabajo);
      impresos++;
      log(`✔ ${t.tipo} ${destino} · pedido #${t.contenido.numeroPedido}${t.contenido.idVenta ? ` · venta ${t.contenido.idVenta}` : ''} (trabajo ${t.idTrabajo})`);
    } catch (err) {
      log(`✖ Trabajo ${t.idTrabajo} (${destino}): ${err.message}`);
      await api.error(t.idTrabajo, err.message).catch((e) => log(`  No se pudo reportar el error: ${e.message}`));
    }
  }
  return impresos;
}

/** Ejecuta el ciclo indefinidamente (sin solapar ciclos). Devuelve una función para detenerlo. */
export function iniciar({ api, config }) {
  let activo = true;
  let temporizador;
  async function ciclo() {
    for (const destino of Object.keys(config.impresoras)) {
      if (!activo) return;
      try {
        await procesarDestino(destino, { api, config });
      } catch (err) {
        log(`⚠ No se pudo consultar la cola de ${destino}: ${err.message}`);
      }
    }
    if (activo) temporizador = setTimeout(ciclo, config.intervaloMs);
  }
  ciclo();
  return () => {
    activo = false;
    clearTimeout(temporizador);
  };
}
