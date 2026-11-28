import { Router } from 'express';
import { autenticar, requierePermiso } from '../../middlewares/auth';
import { idParam, validarBody } from '../../middlewares/validar';
import * as pedidos from '../pedidos/pedidos.service';
import { actualizarMesaSchema, comensalesSchema, crearMesaSchema } from './mesas.schemas';
import * as mesas from './mesas.service';

/** /api/mesas — mapa de mesas (RF-02) y apertura de la atención. */
export const mesasRouter = Router();
mesasRouter.use(autenticar);

mesasRouter.get('/', requierePermiso('mesas:ver'), async (_req, res) => {
  res.json(await mesas.listarMesas());
});

mesasRouter.post('/', requierePermiso('mesas:gestionar'), validarBody(crearMesaSchema), async (req, res) => {
  res.status(201).json(await mesas.crearMesa(req.body));
});

mesasRouter.put(
  '/:id',
  requierePermiso('mesas:gestionar'),
  validarBody(actualizarMesaSchema),
  async (req, res) => {
    res.json(await mesas.actualizarMesa(idParam(req.params.id), req.body));
  },
);

mesasRouter.delete('/:id', requierePermiso('mesas:gestionar'), async (req, res) => {
  await mesas.eliminarMesa(idParam(req.params.id));
  res.status(204).end();
});

/** Abre la mesa: queda Ocupada, asignada a quien la abre, y se crea su pedido. */
mesasRouter.post(
  '/:id/abrir',
  requierePermiso('pedidos:mesa'),
  validarBody(comensalesSchema),
  async (req, res) => {
    res
      .status(201)
      .json(await pedidos.abrirMesa(idParam(req.params.id), req.body.cantidadComensales, req.usuario!));
  },
);

/** Pedido abierto de la mesa. */
mesasRouter.get('/:id/pedido', requierePermiso('pedidos:mesa'), async (req, res) => {
  res.json(await pedidos.pedidoAbiertoDeMesa(idParam(req.params.id)));
});
