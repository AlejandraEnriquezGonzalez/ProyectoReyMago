import { Router } from 'express';
import { autenticar, requierePermiso } from '../../middlewares/auth';
import { idParam, validarBody } from '../../middlewares/validar';
import { cobroSchema, paraLlevarSchema } from './ventas.schemas';
import * as ventas from './ventas.service';

/** /api/ventas — cobro, pedidos para llevar y comprobantes internos. */
export const ventasRouter = Router();
ventasRouter.use(autenticar);
const consultar = requierePermiso('ventas:cobrar', 'caja:gestionar', 'reportes:ver');

/** Cobra el pedido de una mesa (RF-06). */
ventasRouter.post(
  '/pedido/:id/cobrar',
  requierePermiso('ventas:cobrar'),
  validarBody(cobroSchema),
  async (req, res) => {
    res.status(201).json(await ventas.cobrarPedido(idParam(req.params.id), req.body, req.usuario!));
  },
);

/** Pedido para llevar: productos + pago en un solo paso. */
ventasRouter.post(
  '/para-llevar',
  requierePermiso('pedidos:llevar'),
  validarBody(paraLlevarSchema),
  async (req, res) => {
    res.status(201).json(await ventas.pedidoParaLlevar(req.body, req.usuario!));
  },
);

ventasRouter.get('/pedido/:id', consultar, async (req, res) => {
  res.json(await ventas.ventaDePedido(idParam(req.params.id)));
});

ventasRouter.get('/caja/:id', requierePermiso('caja:gestionar'), async (req, res) => {
  res.json(await ventas.ventasDeCaja(idParam(req.params.id)));
});

ventasRouter.get('/:id', consultar, async (req, res) => {
  res.json(await ventas.comprobante(idParam(req.params.id)));
});

ventasRouter.post('/:id/reimprimir', consultar, async (req, res) => {
  res.status(201).json(await ventas.reimprimirComprobante(idParam(req.params.id)));
});
