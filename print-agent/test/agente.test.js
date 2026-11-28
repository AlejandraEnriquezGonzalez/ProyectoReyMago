import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { imprimir, procesarDestino } from '../src/agente.js';
import { crearApi } from '../src/api.js';
import { leerConfig } from '../src/config.js';

const trabajo = (idTrabajo, destino = 'Cocina') => ({
  idTrabajo, tipo: 'Comanda', destino, intentos: 0,
  contenido: { tipo: 'Comanda', destino, numeroPedido: 7, mesa: 2, responsable: 'Jorge', vinculadoCaja: false,
    fechaHora: new Date().toISOString(), items: [{ cantidad: 1, producto: 'Café' }], observacion: null, motivo: null },
});

const baseEnv = { API_URL: 'http://x/api/', AGENTE_CLAVE: 'k', COCINA_MODO: 'archivo', BARRA_MODO: 'archivo' };

test('lee la configuración y valida los datos de cada impresora', () => {
  const c = leerConfig(baseEnv);
  assert.equal(c.apiUrl, 'http://x/api');
  assert.equal(c.impresoras.Cocina.modo, 'archivo');
  assert.throws(() => leerConfig({ ...baseEnv, COCINA_MODO: 'red' }), /COCINA_HOST/);
  assert.throws(() => leerConfig({ ...baseEnv, BARRA_MODO: 'sistema' }), /BARRA_NOMBRE/);
  assert.throws(() => leerConfig({ ...baseEnv, BARRA_MODO: 'sistema', BARRA_NOMBRE: 'x; rm -rf' }), /no permitidos/);
  assert.throws(() => leerConfig({ ...baseEnv, AGENTE_CLAVE: '' }), /AGENTE_CLAVE/);
});

test('modo archivo: guarda el ticket como texto en la carpeta del área', async () => {
  const salidaDir = await mkdtemp(path.join(os.tmpdir(), 'rm-agente-'));
  const config = { ...leerConfig(baseEnv), salidaDir };
  const ruta = await imprimir(trabajo(5), config);
  assert.match(ruta, /cocina/);
  assert.match(await readFile(ruta, 'utf8'), /MESA 2 · #7/);
});

test('modo red: envía los bytes ESC/POS a la IP y puerto de la impresora', async () => {
  const recibido = [];
  const servidor = net.createServer((s) => s.on('data', (d) => recibido.push(d)));
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const { port } = servidor.address();
  const config = leerConfig({ ...baseEnv, COCINA_MODO: 'red', COCINA_HOST: '127.0.0.1', COCINA_PUERTO: String(port) });
  await imprimir(trabajo(6), config);
  servidor.close();
  const bytes = Buffer.concat(recibido);
  assert.deepEqual([...bytes.subarray(0, 2)], [0x1b, 0x40]);
  assert.ok(bytes.includes(Buffer.from('MESA 2')));
});

test('modo red: informa un error claro si la impresora no está conectada', async () => {
  const config = leerConfig({ ...baseEnv, COCINA_MODO: 'red', COCINA_HOST: '127.0.0.1', COCINA_PUERTO: '1' });
  await assert.rejects(imprimir(trabajo(7), config), /No se pudo imprimir en 127.0.0.1:1/);
});

test('procesa la cola en orden, confirma los impresos y reporta los fallidos sin detenerse', async () => {
  const llamadas = [];
  const api = {
    trabajos: async () => [trabajo(1), trabajo(2), trabajo(3)],
    impreso: async (id) => llamadas.push(['impreso', id]),
    error: async (id, msg) => llamadas.push(['error', id, msg]),
  };
  const imprimirFn = async (t) => {
    if (t.idTrabajo === 2) throw new Error('Sin papel');
  };
  const impresos = await procesarDestino('Cocina', { api, config: {}, imprimirFn });
  assert.equal(impresos, 2);
  assert.deepEqual(llamadas, [['impreso', 1], ['error', 2, 'Sin papel'], ['impreso', 3]]);
});

test('el cliente envía la clave del agente y traduce los errores de la API', async () => {
  const peticiones = [];
  const fetchFalso = async (url, opts) => {
    peticiones.push({ url, opts });
    return { ok: url.includes('trabajos?'), status: url.includes('trabajos?') ? 200 : 401, statusText: '', json: async () => (url.includes('trabajos?') ? [] : { error: 'Clave inválida' }) };
  };
  const api = crearApi({ apiUrl: 'http://pos/api', clave: 'secreta' }, fetchFalso);
  assert.deepEqual(await api.trabajos('Barra'), []);
  assert.equal(peticiones[0].url, 'http://pos/api/agente/trabajos?destino=Barra&limite=10');
  assert.equal(peticiones[0].opts.headers['X-Agente-Clave'], 'secreta');
  await assert.rejects(api.impreso(3), /API 401: Clave inválida/);
});
