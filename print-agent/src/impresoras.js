// Envío del ticket a la impresora según su modo de conexión.
import { execFile } from 'node:child_process';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const ejecutar = promisify(execFile);
const TIMEOUT_MS = 8000;

/** Impresora térmica con cable de red (Ethernet): conexión directa al puerto RAW (9100). */
export function enviarRed(buffer, { host, puerto }) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port: puerto });
    socket.setTimeout(TIMEOUT_MS);
    socket.on('connect', () => socket.end(buffer));
    socket.on('timeout', () => socket.destroy(new Error(`La impresora ${host}:${puerto} no responde`)));
    socket.on('error', (err) => reject(new Error(`No se pudo imprimir en ${host}:${puerto}: ${err.message}`)));
    socket.on('close', (conError) => !conError && resolve());
  });
}

/** Impresora USB instalada en este PC (CUPS en macOS/Linux, carpeta compartida en Windows). */
export async function enviarSistema(buffer, { nombre }) {
  const archivo = path.join(os.tmpdir(), `reymago-${Date.now()}-${Math.random().toString(36).slice(2)}.bin`);
  await writeFile(archivo, buffer);
  try {
    if (process.platform === 'win32') {
      // La impresora debe estar compartida en Windows con este mismo nombre.
      await ejecutar('cmd', ['/c', 'copy', '/b', archivo, `\\\\localhost\\${nombre}`], { timeout: TIMEOUT_MS });
    } else {
      await ejecutar('lp', ['-d', nombre, '-o', 'raw', archivo], { timeout: TIMEOUT_MS });
    }
  } catch (err) {
    throw new Error(`No se pudo imprimir en "${nombre}": ${err.stderr?.toString().trim() || err.message}`);
  } finally {
    await unlink(archivo).catch(() => {});
  }
}

/** Modo de pruebas: guarda el ticket como texto en salida/<destino>/. */
export async function enviarArchivo(texto, { salidaDir, destino, idTrabajo }) {
  const dir = path.join(salidaDir, destino.toLowerCase());
  await mkdir(dir, { recursive: true });
  const marca = new Date().toISOString().replace(/[:.]/g, '-');
  const archivo = path.join(dir, `${marca}-trabajo-${idTrabajo}.txt`);
  await writeFile(archivo, texto, 'utf8');
  return archivo;
}
