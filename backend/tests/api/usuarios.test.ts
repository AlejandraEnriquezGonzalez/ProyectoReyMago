import { ADMIN, sesion } from '../helpers/api';
import { cerrarBaseDeDatos, prepararBaseDeDatos } from '../helpers/db';

beforeAll(prepararBaseDeDatos);
afterAll(cerrarBaseDeDatos);

const garzon = {
  rut: '12345678-5',
  nombre: 'Camila Reyes',
  email: 'Camila@ReyMago.cl',
  rol: 'Garzón',
  password: 'Garzon123',
};

describe('PR-14 / RF-14: gestión de trabajadores', () => {
  let idGarzon: number;

  it('registra un trabajador normalizando RUT y correo', async () => {
    const admin = await sesion(ADMIN.email, ADMIN.password);
    const res = await admin.post('/api/usuarios').send(garzon);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      rut: '12.345.678-5',
      email: 'camila@reymago.cl',
      rol: 'Garzón',
      estado: true,
    });
    expect(res.body).not.toHaveProperty('contrasena');
    idGarzon = res.body.idUsuario;
  });

  it('PR-NF02: rechaza RUT o correo duplicados con mensaje informativo', async () => {
    const admin = await sesion(ADMIN.email, ADMIN.password);
    const rutDup = await admin
      .post('/api/usuarios')
      .send({ ...garzon, email: 'otra@reymago.cl', rut: '12.345.678-5' });
    expect(rutDup.status).toBe(409);
    expect(rutDup.body.error).toMatch(/RUT/);
    const mailDup = await admin
      .post('/api/usuarios')
      .send({ ...garzon, rut: '11.222.333-9', email: 'CAMILA@reymago.cl' });
    expect(mailDup.status).toBe(409);
    expect(mailDup.body.error).toMatch(/correo/);
  });

  it('valida RUT, nombre, rol y contraseña', async () => {
    const admin = await sesion(ADMIN.email, ADMIN.password);
    const res = await admin.post('/api/usuarios').send({
      rut: '12.345.678-9',
      nombre: 'A',
      email: 'x',
      rol: 'Mago',
      password: '123',
    });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.details)).toEqual(
      expect.arrayContaining(['rut', 'nombre', 'email', 'rol', 'password']),
    );
  });

  it('actualiza datos y rol', async () => {
    const admin = await sesion(ADMIN.email, ADMIN.password);
    const res = await admin
      .put(`/api/usuarios/${idGarzon}`)
      .send({ nombre: 'Camila R. Soto', rol: 'Cajero' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ nombre: 'Camila R. Soto', rol: 'Cajero' });
    await admin.put(`/api/usuarios/${idGarzon}`).send({ rol: 'Garzón' });
  });

  it('deshabilita y rehabilita la cuenta sin borrarla', async () => {
    const admin = await sesion(ADMIN.email, ADMIN.password);
    const off = await admin.patch(`/api/usuarios/${idGarzon}/estado`).send({ estado: false });
    expect(off.body.estado).toBe(false);
    await expect(sesion('camila@reymago.cl', 'Garzon123')).rejects.toThrow(/403/);

    const lista = await admin.get('/api/usuarios?estado=false');
    expect(lista.body.map((u: { idUsuario: number }) => u.idUsuario)).toContain(idGarzon);

    await admin.patch(`/api/usuarios/${idGarzon}/estado`).send({ estado: true });
    await expect(sesion('camila@reymago.cl', 'Garzon123')).resolves.toBeDefined();
  });

  it('el administrador restablece la contraseña de un trabajador', async () => {
    const admin = await sesion(ADMIN.email, ADMIN.password);
    expect(
      (await admin.put(`/api/usuarios/${idGarzon}/password`).send({ password: 'Reset2026' })).status,
    ).toBe(204);
    await expect(sesion('camila@reymago.cl', 'Reset2026')).resolves.toBeDefined();
  });

  it('filtra por texto y rol', async () => {
    const admin = await sesion(ADMIN.email, ADMIN.password);
    const res = await admin.get('/api/usuarios?q=camila&rol=Garz%C3%B3n');
    expect(res.body).toHaveLength(1);
    const roles = await admin.get('/api/roles');
    expect(roles.body).toEqual(['Administrador', 'Jefe de Local', 'Cajero', 'Garzón', 'Cocina', 'Barra']);
  });

  it('no permite al admin deshabilitarse ni quitarse el rol, ni dejar el sistema sin admin', async () => {
    const admin = await sesion(ADMIN.email, ADMIN.password);
    const me = await admin.get('/api/auth/me');
    const id = me.body.idUsuario;
    expect((await admin.patch(`/api/usuarios/${id}/estado`).send({ estado: false })).status).toBe(409);
    expect((await admin.put(`/api/usuarios/${id}`).send({ rol: 'Cajero' })).status).toBe(409);
  });

  it('responde 404 si el trabajador no existe y 400 si el id no es válido', async () => {
    const admin = await sesion(ADMIN.email, ADMIN.password);
    expect((await admin.get('/api/usuarios/99999')).status).toBe(404);
    expect((await admin.get('/api/usuarios/abc')).status).toBe(400);
  });
});
