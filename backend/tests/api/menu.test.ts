import { AppDataSource } from '../../src/config/data-source';
import { InventarioLote, Proveedor } from '../../src/entities';
import { ADMIN, sesion } from '../helpers/api';
import { cerrarBaseDeDatos, prepararBaseDeDatos } from '../helpers/db';
import { crearUsuarioPrueba } from '../helpers/usuarios';

type Agente = Awaited<ReturnType<typeof sesion>>;
let admin: Agente;
let garzon: Agente;
let jefe: Agente;

beforeAll(async () => {
  await prepararBaseDeDatos();
  admin = await sesion(ADMIN.email, ADMIN.password);
  const g = await crearUsuarioPrueba('Garzón');
  garzon = await sesion(g.email, g.password);
  const j = await crearUsuarioPrueba('Jefe de Local');
  jefe = await sesion(j.email, j.password);
});
afterAll(cerrarBaseDeDatos);

describe('PR-17 / RF-17: categorías', () => {
  let idCategoria: number;

  it('lista las categorías base con su impresora destino y cantidad de productos', async () => {
    const res = await garzon.get('/api/categorias');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          nombreCategoria: 'Empanadas',
          impresoraDestino: 'Cocina',
          cantidadProductos: 0,
        }),
        expect.objectContaining({ nombreCategoria: 'Cafetería', impresoraDestino: 'Barra' }),
      ]),
    );
  });

  it('crea, renombra y cambia la impresora destino; rechaza duplicados y destinos inválidos', async () => {
    const res = await admin
      .post('/api/categorias')
      .send({ nombreCategoria: '  Postres ', impresoraDestino: 'Cocina' });
    expect(res.status).toBe(201);
    expect(res.body.nombreCategoria).toBe('Postres');
    idCategoria = res.body.idCategoria;

    expect(
      (await admin.post('/api/categorias').send({ nombreCategoria: 'postres', impresoraDestino: 'Barra' }))
        .status,
    ).toBe(409);
    expect(
      (await admin.post('/api/categorias').send({ nombreCategoria: 'Vinos', impresoraDestino: 'Bodega' }))
        .status,
    ).toBe(400);

    const upd = await admin.put(`/api/categorias/${idCategoria}`).send({ impresoraDestino: 'Barra' });
    expect(upd.body.impresoraDestino).toBe('Barra');
  });

  it('solo el Administrador gestiona categorías', async () => {
    expect(
      (await garzon.post('/api/categorias').send({ nombreCategoria: 'X', impresoraDestino: 'Cocina' }))
        .status,
    ).toBe(403);
    expect((await jefe.put(`/api/categorias/${idCategoria}`).send({ nombreCategoria: 'Y' })).status).toBe(
      403,
    );
  });

  it('elimina una categoría vacía pero no una con productos', async () => {
    const conProd = await admin
      .post('/api/categorias')
      .send({ nombreCategoria: 'Sándwiches', impresoraDestino: 'Cocina' });
    await admin
      .post('/api/productos')
      .send({ nombre: 'Barros Luco', idCategoria: conProd.body.idCategoria, precioVenta: 5900 });
    expect((await admin.delete(`/api/categorias/${conProd.body.idCategoria}`)).status).toBe(409);
    expect((await admin.delete(`/api/categorias/${idCategoria}`)).status).toBe(204);
  });
});

describe('PR-17 / RF-17: productos', () => {
  let idEmpanadas: number;
  let idProducto: number;

  beforeAll(async () => {
    const cats = (await admin.get('/api/categorias')).body as {
      idCategoria: number;
      nombreCategoria: string;
    }[];
    idEmpanadas = cats.find((c) => c.nombreCategoria === 'Empanadas')!.idCategoria;
  });

  it('crea un producto que controla inventario con stock mínimo', async () => {
    const res = await admin.post('/api/productos').send({
      nombre: 'Empanada de Pino',
      idCategoria: idEmpanadas,
      precioVenta: 2500,
      controlaInventario: true,
      stockMinimo: 10,
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      categoria: 'Empanadas',
      impresoraDestino: 'Cocina',
      disponibilidad: true,
      stockMinimo: 10,
    });
    idProducto = res.body.idProducto;
  });

  it('exige stock mínimo si controla inventario y lo omite si no controla', async () => {
    const sin = await admin.post('/api/productos').send({
      nombre: 'Empanada Queso',
      idCategoria: idEmpanadas,
      precioVenta: 2200,
      controlaInventario: true,
    });
    expect(sin.status).toBe(400);
    expect(sin.body.details.stockMinimo).toBeDefined();

    const noControla = await admin.post('/api/productos').send({
      nombre: 'Café Americano',
      idCategoria: idEmpanadas,
      precioVenta: 1800,
      controlaInventario: false,
      stockMinimo: 5,
    });
    expect(noControla.body.stockMinimo).toBeNull();
  });

  it('PR-NF01: el precio debe ser un entero entre 1 y 1.000.000', async () => {
    for (const precioVenta of [0, 1500.5, 1_000_001, '2500']) {
      const res = await admin
        .post('/api/productos')
        .send({ nombre: `Precio ${precioVenta}`, idCategoria: idEmpanadas, precioVenta });
      expect(res.status).toBe(400);
    }
  });

  it('el nombre es único sin distinguir mayúsculas', async () => {
    const res = await admin
      .post('/api/productos')
      .send({ nombre: 'EMPANADA DE PINO', idCategoria: idEmpanadas, precioVenta: 1 });
    expect(res.status).toBe(409);
  });

  it('actualiza precio y categoría; valida la categoría', async () => {
    const res = await admin.put(`/api/productos/${idProducto}`).send({ precioVenta: 2700 });
    expect(res.body.precioVenta).toBe(2700);
    expect((await admin.put(`/api/productos/${idProducto}`).send({ idCategoria: 9999 })).status).toBe(404);
  });

  it('no permite dejar de controlar inventario si el producto tiene stock en lotes', async () => {
    const proveedor = await AppDataSource.getRepository(Proveedor).findOneByOrFail({});
    await AppDataSource.getRepository(InventarioLote).save({
      idProducto,
      idProveedor: proveedor.idProveedor,
      cantidadInicial: 5,
      stockActual: 5,
      costoUnitario: 900,
      fechaIngreso: new Date(),
    });
    const res = await admin.put(`/api/productos/${idProducto}`).send({ controlaInventario: false });
    expect(res.status).toBe(409);
  });

  it('se marca no disponible (no se borra) y se puede filtrar', async () => {
    const res = await admin
      .patch(`/api/productos/${idProducto}/disponibilidad`)
      .send({ disponibilidad: false });
    expect(res.body.disponibilidad).toBe(false);
    const disponibles = (await garzon.get('/api/productos?disponibilidad=true')).body as {
      idProducto: number;
    }[];
    expect(disponibles.map((p) => p.idProducto)).not.toContain(idProducto);
    const todos = (await garzon.get(`/api/productos?categoria=${idEmpanadas}`)).body as {
      idProducto: number;
    }[];
    expect(todos.map((p) => p.idProducto)).toContain(idProducto);
  });

  it('el garzón consulta productos pero no los gestiona', async () => {
    expect((await garzon.get(`/api/productos/${idProducto}`)).status).toBe(200);
    expect((await garzon.put(`/api/productos/${idProducto}`).send({ precioVenta: 1 })).status).toBe(403);
    expect(
      (await garzon.patch(`/api/productos/${idProducto}/disponibilidad`).send({ disponibilidad: true }))
        .status,
    ).toBe(403);
  });
});

describe('Proveedores', () => {
  it('el Jefe de Local puede crear y renombrar proveedores; no se repiten', async () => {
    const res = await jefe.post('/api/proveedores').send({ nombreProveedor: 'Distribuidora Sur' });
    expect(res.status).toBe(201);
    expect((await admin.post('/api/proveedores').send({ nombreProveedor: 'distribuidora sur' })).status).toBe(
      409,
    );
    const upd = await jefe
      .put(`/api/proveedores/${res.body.idProveedor}`)
      .send({ nombreProveedor: 'Distribuidora Sur Ltda.' });
    expect(upd.body.nombreProveedor).toBe('Distribuidora Sur Ltda.');
    const lista = (await jefe.get('/api/proveedores')).body as { nombreProveedor: string }[];
    expect(lista.map((p) => p.nombreProveedor)).toEqual(
      expect.arrayContaining(['Proveedor genérico', 'Distribuidora Sur Ltda.']),
    );
  });

  it('el garzón no accede a proveedores', async () => {
    expect((await garzon.get('/api/proveedores')).status).toBe(403);
  });
});
