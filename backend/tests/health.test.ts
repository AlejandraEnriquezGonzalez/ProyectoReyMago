import request from 'supertest';
import { createApp } from '../src/app';
import { AppDataSource } from '../src/config/data-source';

describe('PR-NF06 / RNF-06: GET /api/health', () => {
  afterAll(async () => {
    if (AppDataSource.isInitialized) await AppDataSource.destroy();
  });

  it('responde 503 si no hay conexión con la base de datos', async () => {
    const res = await request(createApp()).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ status: 'error', db: 'sin conexión' });
  });

  it('responde ok cuando la base de datos responde', async () => {
    await AppDataSource.initialize();
    const res = await request(createApp()).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', db: 'ok' });
  });

  it('devuelve 404 JSON en rutas de API inexistentes', async () => {
    const res = await request(createApp()).get('/api/no-existe');
    expect(res.status).toBe(404);
  });
});
