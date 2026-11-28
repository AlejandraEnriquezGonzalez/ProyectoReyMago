import request from 'supertest';
import { createApp } from '../../src/app';

export const app = createApp();
export const ADMIN = { email: 'admin@reymago.cl', password: 'Cambiar.123' };

/** Devuelve un agente de supertest con la cookie de sesión ya puesta. */
export async function sesion(email: string, password: string) {
  const agente = request.agent(app);
  const res = await agente.post('/api/auth/login').send({ email, password });
  if (res.status !== 200)
    throw new Error(`Login falló para ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  return agente;
}
