import request from 'supertest';
import { AppDataSource } from '../../src/config/data-source';
import { Usuario } from '../../src/entities';
import { ADMIN, app, sesion } from '../helpers/api';
import { cerrarBaseDeDatos, prepararBaseDeDatos } from '../helpers/db';

beforeAll(prepararBaseDeDatos);
afterAll(cerrarBaseDeDatos);

const crearTrabajador = async (datos: Record<string, unknown>) => {
  const admin = await sesion(ADMIN.email, ADMIN.password);
  return admin.post('/api/usuarios').send(datos);
};

describe('PR-01 / RF-01: inicio de sesión', () => {
  it('acepta credenciales válidas, deja cookie httpOnly y devuelve rol y permisos', async () => {
    const res = await request(app).post('/api/auth/login').send(ADMIN);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ email: ADMIN.email, rol: 'Administrador' });
    expect(res.body.permisos).toContain('usuarios:gestionar');
    expect(res.body).not.toHaveProperty('contrasena');
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/rm_sesion=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
  });

  it('el correo no distingue mayúsculas ni espacios', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: '  ADMIN@reymago.cl ', password: ADMIN.password });
    expect(res.status).toBe(200);
  });

  it('rechaza contraseña incorrecta y correo inexistente con el mismo mensaje', async () => {
    const a = await request(app).post('/api/auth/login').send({ email: ADMIN.email, password: 'mala1234' });
    const b = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nadie@reymago.cl', password: 'mala1234' });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.error).toBe(b.body.error);
  });

  it('valida que vengan correo y contraseña', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: '' });
    expect(res.status).toBe(400);
  });

  it('un usuario deshabilitado no puede entrar y su sesión abierta deja de valer', async () => {
    await crearTrabajador({
      rut: '9.876.543-3',
      nombre: 'Garzón Temporal',
      email: 'temporal@reymago.cl',
      rol: 'Garzón',
      password: 'Clave1234',
    });
    const garzon = await sesion('temporal@reymago.cl', 'Clave1234');
    expect((await garzon.get('/api/auth/me')).status).toBe(200);

    await AppDataSource.getRepository(Usuario).update({ email: 'temporal@reymago.cl' }, { estado: false });

    expect((await garzon.get('/api/auth/me')).status).toBe(401);
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'temporal@reymago.cl', password: 'Clave1234' });
    expect(login.status).toBe(403);
  });

  it('/me sin sesión o con token falso responde 401', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    const falso = await request(app).get('/api/auth/me').set('Cookie', 'rm_sesion=token.falso.123');
    expect(falso.status).toBe(401);
  });

  it('logout borra la cookie', async () => {
    const agente = await sesion(ADMIN.email, ADMIN.password);
    const res = await agente.post('/api/auth/logout');
    expect(res.status).toBe(204);
    expect((await agente.get('/api/auth/me')).status).toBe(401);
  });
});

describe('PR-NF05 / RNF-05: seguridad de autenticación', () => {
  it('las contraseñas se guardan como hash bcrypt, nunca en texto', async () => {
    await crearTrabajador({
      rut: '15.666.777-3',
      nombre: 'Cajera Prueba',
      email: 'cajera@reymago.cl',
      rol: 'Cajero',
      password: 'Caja12345',
    });
    const fila = await AppDataSource.getRepository(Usuario)
      .createQueryBuilder('u')
      .addSelect('u.contrasena')
      .where('u.email = :e', { e: 'cajera@reymago.cl' })
      .getOneOrFail();
    expect(fila.contrasena).not.toContain('Caja12345');
    expect(fila.contrasena).toMatch(/^\$2[aby]\$\d{2}\$.{53}$/);
  });

  it('un rol sin permiso recibe 403 al intentar gestionar trabajadores', async () => {
    const cajera = await sesion('cajera@reymago.cl', 'Caja12345');
    expect((await cajera.get('/api/usuarios')).status).toBe(403);
    expect((await cajera.post('/api/usuarios').send({})).status).toBe(403);
  });

  it('el usuario puede cambiar su contraseña conociendo la actual', async () => {
    const cajera = await sesion('cajera@reymago.cl', 'Caja12345');
    const mala = await cajera
      .put('/api/auth/password')
      .send({ passwordActual: 'otra1234', passwordNueva: 'Nueva1234' });
    expect(mala.status).toBe(400);
    const debil = await cajera
      .put('/api/auth/password')
      .send({ passwordActual: 'Caja12345', passwordNueva: 'corta' });
    expect(debil.status).toBe(400);
    const ok = await cajera
      .put('/api/auth/password')
      .send({ passwordActual: 'Caja12345', passwordNueva: 'Nueva1234' });
    expect(ok.status).toBe(204);
    await expect(sesion('cajera@reymago.cl', 'Nueva1234')).resolves.toBeDefined();
  });
});
