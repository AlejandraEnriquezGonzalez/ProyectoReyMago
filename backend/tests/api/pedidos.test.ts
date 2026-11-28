import { AppDataSource } from '../../src/config/data-source';
import { DetallePedido, Mesa, Pedido, ProductoMenu, TrabajoImpresion } from '../../src/entities';
import { ADMIN, sesion } from '../helpers/api';
import { crearCatalogoPrueba } from '../helpers/catalogo';
import { cerrarBaseDeDatos, prepararBaseDeDatos } from '../helpers/db';
import { crearUsuarioPrueba } from '../helpers/usuarios';

type Agente = Awaited<ReturnType<typeof sesion>>;
let admin: Agente;
let garzon: Agente;
let garzon2: Agente;
let cajero: Agente;
let idGarzon: number;
let prod: Awaited<ReturnType<typeof crearCatalogoPrueba>>;

beforeAll(async () => {
  await prepararBaseDeDatos();
  prod = await crearCatalogoPrueba();
  admin = await sesion(ADMIN.email, ADMIN.password);
  const g = await crearUsuarioPrueba('Garzón');
  idGarzon = g.idUsuario;
  garzon = await sesion(g.email, g.password);
  const g2 = await crearUsuarioPrueba('Garzón');
  garzon2 = await sesion(g2.email, g2.password);
  const c = await crearUsuarioPrueba('Cajero');
  cajero = await sesion(c.email, c.password);
});
afterAll(cerrarBaseDeDatos);

const trabajos = (idPedido: number) =>
  AppDataSource.getRepository(TrabajoImpresion)
    .createQueryBuilder('t')
    .innerJoin('t.comanda', 'c')
    .where('c.idPedido = :idPedido', { idPedido })
    .orderBy('t.idTrabajo', 'ASC')
    .getMany();

describe('PR-02 / RF-02: estado de las mesas', () => {
  it('al abrir la mesa queda Ocupada, asignada al garzón, con número de pedido diario', async () => {
    const res = await garzon.post('/api/mesas/1/abrir').send({ cantidadComensales: 3 });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      numeroPedido: 1,
      tipoPedido: 'Mesa',
      estadoPedido: 'Abierto',
      vinculadoCaja: false,
      cantidadComensales: 3,
    });
    expect(res.body.responsable.idUsuario).toBe(idGarzon);

    const mapa = (await garzon2.get('/api/mesas')).body as {
      idMesa: number;
      estado: string;
      responsable: { nombre: string } | null;
      pedido: unknown;
    }[];
    const mesa1 = mapa.find((m) => m.idMesa === 1)!;
    expect(mesa1.estado).toBe('Ocupada');
    expect(mesa1.responsable?.nombre).toBe('Garzón de prueba');
    expect(mapa.find((m) => m.idMesa === 2)!.estado).toBe('Disponible');
  });

  it('no se puede abrir una mesa ocupada ni superar su capacidad; los comensales son obligatorios', async () => {
    expect((await garzon2.post('/api/mesas/1/abrir').send({ cantidadComensales: 2 })).status).toBe(409);
    expect((await garzon.post('/api/mesas/2/abrir').send({ cantidadComensales: 5 })).status).toBe(400);
    expect((await garzon.post('/api/mesas/2/abrir').send({})).status).toBe(400);
  });

  it('si la abre el cajero queda vinculada a Caja y el correlativo sigue', async () => {
    const res = await cajero.post('/api/mesas/3/abrir').send({ cantidadComensales: 2 });
    expect(res.body).toMatchObject({ numeroPedido: 2, vinculadoCaja: true });
  });

  it('cancelar sin productos enviados libera la mesa (lo puede hacer el responsable)', async () => {
    const abierto = await garzon.post('/api/mesas/2/abrir').send({ cantidadComensales: 2 });
    expect(
      (await garzon2.post(`/api/pedidos/${abierto.body.idPedido}/cancelar`).send({ motivo: 'Se fueron' }))
        .status,
    ).toBe(403);
    const res = await garzon
      .post(`/api/pedidos/${abierto.body.idPedido}/cancelar`)
      .send({ motivo: 'Clientes se retiraron' });
    expect(res.body.estadoPedido).toBe('Cancelado');
    const mesa = await AppDataSource.getRepository(Mesa).findOneByOrFail({ idMesa: 2 });
    expect(mesa).toMatchObject({ estado: 'Disponible', idUsuario: null });
  });
});

describe('PR-03 / PR-04 / PR-05: pedidos y comandas', () => {
  let idPedido: number;

  beforeAll(async () => {
    idPedido = (await garzon.get('/api/mesas/1/pedido')).body.idPedido;
  });

  it('PR-03/PR-04: separa el envío en una comanda de Cocina y otra de Barra, y encola su impresión', async () => {
    const res = await garzon.post(`/api/pedidos/${idPedido}/comandas`).send({
      items: [
        { idProducto: prod.empanada.idProducto, cantidad: 2 },
        { idProducto: prod.cafe.idProducto, cantidad: 1 },
        { idProducto: prod.empanada.idProducto, cantidad: 1 },
      ],
      observacion: 'Una empanada sin aceitunas',
    });
    expect(res.status).toBe(201);
    expect(res.body.comandas).toHaveLength(2);
    const cocina = res.body.comandas.find((c: { destino: string }) => c.destino === 'Cocina');
    const barra = res.body.comandas.find((c: { destino: string }) => c.destino === 'Barra');
    expect(cocina.detalles).toEqual([
      expect.objectContaining({ producto: 'Empanada de Pino', cantidad: 3, precioUnitarioCobrado: 2500 }),
    ]);
    expect(barra.detalles).toEqual([expect.objectContaining({ producto: 'Café Americano', cantidad: 1 })]);
    expect(cocina.observacion).toBe('Una empanada sin aceitunas');
    expect(res.body.totales).toMatchObject({ bruto: 9300, neto: 7815, iva: 1485, propinaSugerida: 930 });

    const cola = await trabajos(idPedido);
    expect(cola.map((t) => [t.tipo, t.destino, t.estado])).toEqual([
      ['Comanda', 'Cocina', 'Pendiente'],
      ['Comanda', 'Barra', 'Pendiente'],
    ]);
    expect(cola[0].contenido).toMatchObject({
      mesa: 1,
      numeroPedido: 1,
      items: [{ cantidad: 3, producto: 'Empanada de Pino' }],
    });
  });

  it('PR-05: el pedido conserva el precio con que se registró aunque cambie el menú', async () => {
    await admin.put(`/api/productos/${prod.empanada.idProducto}`).send({ precioVenta: 3000 });
    const res = await garzon2
      .post(`/api/pedidos/${idPedido}/comandas`)
      .send({ items: [{ idProducto: prod.empanada.idProducto, cantidad: 1 }] });
    const precios = res.body.comandas.flatMap((c: { detalles: { precioUnitarioCobrado: number }[] }) =>
      c.detalles.map((d) => d.precioUnitarioCobrado),
    );
    expect(precios).toEqual([2500, 1800, 3000]);
    expect(res.body.totales.bruto).toBe(12300);
  });

  it('cualquier garzón puede agregar productos a una mesa abierta (también a una de Caja)', async () => {
    const deCaja = (await cajero.get('/api/mesas/3/pedido')).body.idPedido;
    const res = await garzon
      .post(`/api/pedidos/${deCaja}/comandas`)
      .send({ items: [{ idProducto: prod.cafe.idProducto, cantidad: 2 }] });
    expect(res.status).toBe(201);
    expect(res.body.vinculadoCaja).toBe(true);
  });

  it('bloquea si no hay stock disponible: excluye lotes vencidos y descuenta lo reservado en pedidos abiertos', async () => {
    const catalogo = (await garzon.get('/api/pedidos/catalogo')).body as {
      idProducto: number;
      stockDisponible: number | null;
    }[];
    expect(catalogo.find((p) => p.idProducto === prod.agotable.idProducto)!.stockDisponible).toBe(5);
    expect(catalogo.find((p) => p.idProducto === prod.cafe.idProducto)!.stockDisponible).toBeNull();

    expect(
      (
        await garzon
          .post(`/api/pedidos/${idPedido}/comandas`)
          .send({ items: [{ idProducto: prod.agotable.idProducto, cantidad: 4 }] })
      ).status,
    ).toBe(201);
    const otro = (await cajero.get('/api/mesas/3/pedido')).body.idPedido;
    const res = await garzon
      .post(`/api/pedidos/${otro}/comandas`)
      .send({ items: [{ idProducto: prod.agotable.idProducto, cantidad: 2 }] });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/Stock insuficiente: Empanada Camarón \(disponibles: 1\)/);
  });

  it('rechaza productos no disponibles y no registra nada parcialmente', async () => {
    await AppDataSource.getRepository(ProductoMenu).update(prod.cafe.idProducto, { disponibilidad: false });
    const antes = await AppDataSource.getRepository(DetallePedido).count();
    const res = await garzon.post(`/api/pedidos/${idPedido}/comandas`).send({
      items: [
        { idProducto: prod.empanada.idProducto, cantidad: 1 },
        { idProducto: prod.cafe.idProducto, cantidad: 1 },
      ],
    });
    expect(res.status).toBe(409);
    expect(await AppDataSource.getRepository(DetallePedido).count()).toBe(antes);
    await AppDataSource.getRepository(ProductoMenu).update(prod.cafe.idProducto, { disponibilidad: true });
  });

  it('valida los productos del envío', async () => {
    expect((await garzon.post(`/api/pedidos/${idPedido}/comandas`).send({ items: [] })).status).toBe(400);
    expect(
      (
        await garzon
          .post(`/api/pedidos/${idPedido}/comandas`)
          .send({ items: [{ idProducto: 1, cantidad: 0 }] })
      ).status,
    ).toBe(400);
    expect(
      (
        await garzon
          .post(`/api/pedidos/${idPedido}/comandas`)
          .send({ items: [{ idProducto: 99999, cantidad: 1 }] })
      ).status,
    ).toBe(404);
  });

  it('corrige la cantidad de comensales dentro de la capacidad', async () => {
    expect(
      (await garzon.put(`/api/pedidos/${idPedido}/comensales`).send({ cantidadComensales: 4 })).body
        .cantidadComensales,
    ).toBe(4);
    expect(
      (await garzon.put(`/api/pedidos/${idPedido}/comensales`).send({ cantidadComensales: 9 })).status,
    ).toBe(400);
  });
});

describe('PR-19 / RF-19: anulaciones y cancelación', () => {
  let idPedido: number;
  let detalle: { idDetallePedido: number; cantidad: number };

  beforeAll(async () => {
    const res = await garzon.get('/api/mesas/1/pedido');
    idPedido = res.body.idPedido;
    detalle = res.body.comandas[0].detalles[0];
  });

  it('el garzón no puede anular productos ya enviados', async () => {
    const res = await garzon
      .post(`/api/pedidos/${idPedido}/anular`)
      .send({ lineas: [{ idDetallePedido: detalle.idDetallePedido }], motivo: 'Error' });
    expect(res.status).toBe(403);
  });

  it('el cajero anula parcialmente: la línea no se borra y se imprime la anulación en el área', async () => {
    const res = await cajero.post(`/api/pedidos/${idPedido}/anular`).send({
      lineas: [{ idDetallePedido: detalle.idDetallePedido, cantidad: 1 }],
      motivo: 'Cliente cambió de opinión',
    });
    expect(res.status).toBe(200);
    const lineas = res.body.comandas[0].detalles;
    expect(lineas).toEqual([
      expect.objectContaining({ cantidad: 2, estado: 'Activo' }),
      expect.objectContaining({ cantidad: 1, estado: 'Cancelado' }),
    ]);
    const anulacion = (await trabajos(idPedido)).at(-1)!;
    expect(anulacion).toMatchObject({ tipo: 'Anulación', destino: 'Cocina' });
    expect(anulacion.contenido).toMatchObject({
      motivo: 'Cliente cambió de opinión',
      items: [{ cantidad: 1, producto: 'Empanada de Pino' }],
    });
  });

  it('el garzón no puede cancelar un pedido con productos enviados; el cajero sí, y libera la mesa', async () => {
    expect(
      (await garzon.post(`/api/pedidos/${idPedido}/cancelar`).send({ motivo: 'Se fueron' })).status,
    ).toBe(403);
    const res = await cajero
      .post(`/api/pedidos/${idPedido}/cancelar`)
      .send({ motivo: 'Reclamo del cliente' });
    expect(res.body.estadoPedido).toBe('Cancelado');
    expect(
      res.body.comandas.every((c: { estadoPreparacion: string }) => c.estadoPreparacion === 'Cancelada'),
    ).toBe(true);
    expect(res.body.totales.bruto).toBe(0);
    expect((await AppDataSource.getRepository(Mesa).findOneByOrFail({ idMesa: 1 })).estado).toBe(
      'Disponible',
    );
    expect(
      (await AppDataSource.getRepository(Pedido).findOneByOrFail({ idPedido })).fechaHoraCierre,
    ).not.toBeNull();
  });
});

describe('PR-13 / RF-13: comandas en orden FIFO', () => {
  let ids: number[];

  beforeAll(async () => {
    const p = (await garzon.post('/api/mesas/4/abrir').send({ cantidadComensales: 2 })).body.idPedido;
    await garzon
      .post(`/api/pedidos/${p}/comandas`)
      .send({ items: [{ idProducto: prod.empanada.idProducto, cantidad: 1 }] });
    await new Promise((r) => setTimeout(r, 1100));
    await garzon
      .post(`/api/pedidos/${p}/comandas`)
      .send({ items: [{ idProducto: prod.empanada.idProducto, cantidad: 2 }] });
    const lista = (await garzon.get('/api/comandas?estado=En%20Preparaci%C3%B3n&destino=Cocina')).body as {
      idComanda: number;
      fechaHoraEnvio: string;
      pedido: { idMesa: number };
    }[];
    ids = lista.filter((c) => c.pedido.idMesa === 4).map((c) => c.idComanda);
  });

  it('lista las pendientes de un área de la más antigua a la más nueva', async () => {
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBeLessThan(ids[1]);
    const lista = (await garzon.get('/api/comandas?destino=Cocina')).body as { fechaHoraEnvio: string }[];
    const fechas = lista.map((c) => new Date(c.fechaHoraEnvio).getTime());
    expect([...fechas].sort((a, b) => a - b)).toEqual(fechas);
  });

  it('cualquier garzón marca la comanda como entregada una sola vez', async () => {
    expect((await garzon2.patch(`/api/comandas/${ids[0]}/entregar`)).body.estadoPreparacion).toBe(
      'Entregado',
    );
    expect((await garzon2.patch(`/api/comandas/${ids[0]}/entregar`)).status).toBe(409);
    const pendientes = (await garzon.get('/api/comandas?estado=En%20Preparaci%C3%B3n&destino=Cocina'))
      .body as { idComanda: number }[];
    expect(pendientes.map((c) => c.idComanda)).not.toContain(ids[0]);
  });

  it('reimprimir encola el ticket marcado como reimpresión', async () => {
    const res = await garzon.post(`/api/comandas/${ids[1]}/reimprimir`);
    expect(res.status).toBe(201);
    const t = await AppDataSource.getRepository(TrabajoImpresion).findOneByOrFail({
      idTrabajo: res.body.idTrabajo,
    });
    expect(t.contenido).toMatchObject({
      reimpresion: true,
      items: [{ cantidad: 2, producto: 'Empanada de Pino' }],
    });
  });
});

describe('PR-20 / RF-20 / PR-NF08: gestión de mesas', () => {
  it('Administrador y Jefe crean y editan mesas; el garzón no', async () => {
    expect(
      (await admin.post('/api/mesas').send({ idMesa: 20, ubicacion: 'Terraza', capacidadPersonas: 4 }))
        .status,
    ).toBe(201);
    expect(
      (await admin.post('/api/mesas').send({ idMesa: 20, ubicacion: 'Terraza', capacidadPersonas: 4 }))
        .status,
    ).toBe(409);
    expect((await admin.put('/api/mesas/20').send({ capacidadPersonas: 6 })).body.capacidadPersonas).toBe(6);
    expect(
      (await garzon.post('/api/mesas').send({ idMesa: 21, ubicacion: 'Terraza', capacidadPersonas: 4 }))
        .status,
    ).toBe(403);
    expect((await admin.delete('/api/mesas/20')).status).toBe(204);
    expect((await admin.delete('/api/mesas/1')).status).toBe(409);
  });
});
