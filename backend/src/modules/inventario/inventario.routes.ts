import { Router } from 'express';
import { ESTADOS_CONTEO, type EstadoConteo } from '../../entities';
import { tienePermiso } from '../../auth/permisos';
import { autenticar, requierePermiso } from '../../middlewares/auth';
import { idParam, validarBody } from '../../middlewares/validar';
import {
  confirmarConteoSchema,
  conteoSchema,
  filtrosMovimientosSchema,
  ingresoLoteSchema,
  mermaSchema,
  regularizarSchema,
} from './inventario.schemas';
import * as inv from './inventario.service';
import { crearProductoSchema } from '../menu/menu.schemas';
import * as menu from '../menu/menu.service';

/** /api/inventario — lotes (RF-09), movimientos (RF-11), mermas, conteo físico (RF-15) y alertas. */
export const inventarioRouter = Router();
inventarioRouter.use(autenticar);
const gestionar = requierePermiso('inventario:gestionar');
const merma = requierePermiso('inventario:merma', 'inventario:gestionar');

inventarioRouter.get('/stock', gestionar, async (_req, res) => {
  res.json(await inv.resumenStock());
});

inventarioRouter.get('/alertas', gestionar, async (_req, res) => {
  res.json(await inv.alertas());
});

/** Lotes. ?producto=&conStock=true. Quien registra mermas también los consulta. */
inventarioRouter.get('/lotes', merma, async (req, res) => {
  res.json(
    await inv.listarLotes({
      idProducto: Number(req.query.producto) > 0 ? Number(req.query.producto) : undefined,
      conStock: req.query.conStock === 'true',
    }),
  );
});

inventarioRouter.post('/lotes', gestionar, validarBody(ingresoLoteSchema), async (req, res) => {
  res.status(201).json(await inv.ingresarLote(req.body, req.usuario!));
});

/**
 * Producto nuevo SIN lote desde Inventario (Admin y Jefe): productos que no controlan inventario
 * (p. ej., café o jugos preparados). Los que controlan inventario se crean junto con su primer lote.
 */
inventarioRouter.post('/productos', gestionar, validarBody(crearProductoSchema), async (req, res) => {
  res.status(201).json(await menu.crearProducto(req.body));
});

inventarioRouter.post('/mermas', merma, validarBody(mermaSchema), async (req, res) => {
  res.status(201).json(await inv.registrarMerma(req.body, req.usuario!));
});

/** Historial de movimientos. Garzón y Cajero solo ven sus propias mermas. */
inventarioRouter.get('/movimientos', merma, async (req, res) => {
  const f = filtrosMovimientosSchema.parse(req.query);
  const completo = tienePermiso(req.usuario!.rol, 'inventario:gestionar');
  res.json(
    await inv.listarMovimientos(completo ? f : { ...f, tipo: 'Merma', soloUsuario: req.usuario!.idUsuario }),
  );
});

inventarioRouter.get('/faltantes', gestionar, async (_req, res) => {
  res.json(await inv.faltantes());
});

inventarioRouter.post(
  '/faltantes/regularizar',
  gestionar,
  validarBody(regularizarSchema),
  async (req, res) => {
    res.json(await inv.regularizarFaltante(req.body, req.usuario!));
  },
);

inventarioRouter.get('/conteos', gestionar, async (req, res) => {
  const estado = ESTADOS_CONTEO.includes(req.query.estado as EstadoConteo)
    ? (req.query.estado as EstadoConteo)
    : undefined;
  res.json(await inv.listarConteos(estado));
});

inventarioRouter.post('/conteos', gestionar, validarBody(conteoSchema), async (req, res) => {
  res.status(201).json(await inv.registrarConteo(req.body, req.usuario!));
});

inventarioRouter.post(
  '/conteos/:id/confirmar',
  gestionar,
  validarBody(confirmarConteoSchema),
  async (req, res) => {
    res.json(await inv.confirmarAjuste(idParam(req.params.id), req.body.motivo, req.usuario!));
  },
);

inventarioRouter.post('/conteos/:id/descartar', gestionar, async (req, res) => {
  res.json(await inv.descartarConteo(idParam(req.params.id)));
});
