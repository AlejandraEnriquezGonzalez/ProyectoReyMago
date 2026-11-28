import request from 'supertest';
import { AppDataSource } from '../../src/config/data-source';
import { TrabajoImpresion } from '../../src/entities';
import { MAX_INTENTOS } from '../../src/modules/impresion/impresion.service';
import { app, sesion } from '../helpers/api';
import { crearCatalogoPrueba } from '../helpers/catalogo';
import { cerrarBaseDeDatos, prepararBaseDeDatos } from '../helpers/db';
import { crearUsuarioPrueba } from '../helpers/usuarios';

const CLAVE = process.env.PRINT_AGENT_API_KEY!;
const agente = {
  get: (ruta: string) => request(app).get(`/api/agente${ruta}`).set('X-Agente-Clave', CLAVE),
  post: (ruta: string, cuerpo: object = {}) =>
    request(app).post(`/api/agente${ruta}`).set('X-Agente-Clave', CLAVE).send(cuerpo),
};

let garzon: Awaited<ReturnType<typeof sesion>>;

beforeAll(async () => {
  await prepararBaseDeDatos();
  const prod = await crearCatalogoPrueba();
  const g = await crearUsuarioPrueba('Garzón');
  garzon = await sesion(g.email, g.password);
  const p = (await garzon.post('/api/mesas/1/abrir').send({ cantidadComensales: 2 })).body.idPedido;
  await garzon.post(`/api/pedidos/${p}/comandas`).send({
    items: [
      { idProducto: prod.empanada.idProducto, cantidad: 2 },
      { idProducto: prod.cafe.idProducto, cantidad: 1 },
    ],
  });
  await garzon
    .post(`/api/pedidos/${p}/comandas`)
    .send({ items: [{ idProducto: prod.empanada.idProducto, cantidad: 1 }] });
});
afterAll(cerrarBaseDeDatos);

describe('API del agente de impresión (RF-04)', () => {
  it('rechaza peticiones sin la clave del agente o con una clave incorrecta', async () => {
    expect((await request(app).get('/api/agente/trabajos')).status).toBe(401);
    expect((await request(app).get('/api/agente/trabajos').set('X-Agente-Clave', 'otra')).status).toBe(401);
    expect((await garzon.get('/api/agente/trabajos')).status).toBe(401);
  });

  it('entrega los trabajos de un destino en orden FIFO con el ticket ya armado', async () => {
    const res = await agente.get('/trabajos?destino=Cocina');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].idTrabajo).toBeLessThan(res.body[1].idTrabajo);
    expect(res.body[0].contenido).toMatchObject({
      destino: 'Cocina',
      mesa: 1,
      items: [{ cantidad: 2, producto: 'Empanada de Pino' }],
    });
    expect((await agente.get('/trabajos?destino=Barra')).body).toHaveLength(1);
  });

  it('un trabajo impreso sale de la cola', async () => {
    const [primero] = (await agente.get('/trabajos?destino=Cocina')).body;
    expect((await agente.post(`/trabajos/${primero.idTrabajo}/impreso`)).body.estado).toBe('Impreso');
    const cola = (await agente.get('/trabajos?destino=Cocina')).body as { idTrabajo: number }[];
    expect(cola.map((t) => t.idTrabajo)).not.toContain(primero.idTrabajo);
    const t = await AppDataSource.getRepository(TrabajoImpresion).findOneByOrFail({
      idTrabajo: primero.idTrabajo,
    });
    expect(t.fechaImpresion).not.toBeNull();
  });

  it('un trabajo con error se reintenta hasta el máximo y luego queda para revisión en la sala', async () => {
    const [t] = (await agente.get('/trabajos?destino=Barra')).body;
    for (let i = 1; i <= MAX_INTENTOS; i++) {
      const r = await agente.post(`/trabajos/${t.idTrabajo}/error`, { mensaje: 'Impresora sin papel' });
      expect(r.body.intentos).toBe(i);
    }
    expect((await agente.get('/trabajos?destino=Barra')).body).toHaveLength(0);

    const estado = (await garzon.get('/api/impresion/estado')).body;
    expect(estado.conError).toBe(1);
    expect(estado.trabajos[0]).toMatchObject({
      idTrabajo: t.idTrabajo,
      destino: 'Barra',
      ultimoError: 'Impresora sin papel',
      idMesa: 1,
    });

    expect((await garzon.post(`/api/impresion/trabajos/${t.idTrabajo}/reintentar`)).body.estado).toBe(
      'Pendiente',
    );
    expect((await agente.get('/trabajos?destino=Barra')).body).toHaveLength(1);
    expect((await garzon.post(`/api/impresion/trabajos/${t.idTrabajo}/reintentar`)).status).toBe(409);
  });

  it('informa los tickets pendientes atrasados', async () => {
    await AppDataSource.getRepository(TrabajoImpresion).update(
      { estado: 'Pendiente' },
      { fechaCreacion: new Date(Date.now() - 5 * 60000) },
    );
    const estado = (await garzon.get('/api/impresion/estado')).body;
    expect(estado.atrasados).toBe(2);
  });

  it('no informa como problema los trabajos ya impresos (incluidas las anulaciones)', async () => {
    const cajero = await crearUsuarioPrueba('Cajero');
    const caja = await sesion(cajero.email, cajero.password);
    const idPedido = (await garzon.get('/api/mesas/1/pedido')).body.idPedido;
    await caja.post(`/api/pedidos/${idPedido}/cancelar`).send({ motivo: 'Prueba' });
    for (const t of (await agente.get('/trabajos?limite=50')).body)
      await agente.post(`/trabajos/${t.idTrabajo}/impreso`);
    const estado = (await garzon.get('/api/impresion/estado')).body;
    expect(estado).toMatchObject({ atrasados: 0, conError: 0, trabajos: [] });
  });

  it('valida el mensaje de error y el trabajo', async () => {
    expect((await agente.post('/trabajos/999999/impreso')).status).toBe(404);
    expect((await agente.post('/trabajos/1/error', {})).status).toBe(400);
  });
});
