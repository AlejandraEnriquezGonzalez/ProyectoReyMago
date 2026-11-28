import { Router } from 'express';
import { autenticar, requierePermiso } from '../../middlewares/auth';
import { idParam, validarBody } from '../../middlewares/validar';
import { abrirCajaSchema, cerrarCajaSchema, movimientoSchema } from './caja.schemas';
import * as caja from './caja.service';

/** /api/caja — turnos de caja, movimientos y arqueo. */
export const cajaRouter = Router();
cajaRouter.use(autenticar);
const gestionar = requierePermiso('caja:gestionar');

/** Si hay caja abierta (sin montos). Lo usan también quienes cobran (Garzón). */
cajaRouter.get('/estado', requierePermiso('caja:gestionar', 'ventas:cobrar'), async (_req, res) => {
  res.json(await caja.estadoCaja());
});

cajaRouter.get('/actual', gestionar, async (_req, res) => {
  res.json(await caja.resumenActual());
});

cajaRouter.get('/historial', gestionar, async (_req, res) => {
  res.json(await caja.historial());
});

cajaRouter.get('/:id', gestionar, async (req, res) => {
  res.json(await caja.resumen(idParam(req.params.id)));
});

cajaRouter.post('/abrir', gestionar, validarBody(abrirCajaSchema), async (req, res) => {
  res.status(201).json(await caja.abrir(req.body, req.usuario!));
});

cajaRouter.post('/:id/movimientos', gestionar, validarBody(movimientoSchema), async (req, res) => {
  res.status(201).json(await caja.registrarMovimiento(idParam(req.params.id), req.body));
});

cajaRouter.post('/:id/cerrar', gestionar, validarBody(cerrarCajaSchema), async (req, res) => {
  res.json(await caja.cerrar(idParam(req.params.id), req.body.saldoContado));
});
