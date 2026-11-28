import { Router } from 'express';
import { z } from 'zod';
import { DESTINOS } from '../../entities';
import { autenticarAgente } from '../../middlewares/agente';
import { autenticar, requierePermiso } from '../../middlewares/auth';
import { idParam, validarBody } from '../../middlewares/validar';
import * as impresion from './impresion.service';

const consultaSchema = z.object({
  destino: z.enum(DESTINOS).optional(),
  limite: z.coerce.number().int().min(1).max(50).default(10),
});
const errorSchema = z.object({ mensaje: z.string().trim().min(1).max(255) });

/** /api/agente — usado SOLO por el agente de impresión local (clave X-Agente-Clave). */
export const agenteRouter = Router();
agenteRouter.use(autenticarAgente);

agenteRouter.get('/trabajos', async (req, res) => {
  const { destino, limite } = consultaSchema.parse(req.query);
  res.json(await impresion.pendientes(destino, limite));
});
agenteRouter.post('/trabajos/:id/impreso', async (req, res) => {
  res.json(await impresion.marcarImpreso(idParam(req.params.id)));
});
agenteRouter.post('/trabajos/:id/error', validarBody(errorSchema), async (req, res) => {
  res.json(await impresion.marcarError(idParam(req.params.id), req.body.mensaje));
});

/** /api/impresion — vista de la sala sobre el estado de la impresión. */
export const impresionRouter = Router();
impresionRouter.use(autenticar, requierePermiso('comandas:entregar'));

impresionRouter.get('/estado', async (_req, res) => {
  res.json(await impresion.estado());
});
impresionRouter.post('/trabajos/:id/reintentar', async (req, res) => {
  res.json(await impresion.reintentar(idParam(req.params.id)));
});
