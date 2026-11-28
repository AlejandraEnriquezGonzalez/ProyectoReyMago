import { Router } from 'express';
import { autenticar, requierePermiso } from '../../middlewares/auth';
import { idParam, validarBody } from '../../middlewares/validar';
import { comensalesSchema } from '../mesas/mesas.schemas';
import {
  anularLineasSchema,
  cancelarPedidoSchema,
  enviarComandaSchema,
  filtrosComandasSchema,
} from './pedidos.schemas';
import * as pedidos from './pedidos.service';

// ---------- /api/pedidos ----------
export const pedidosRouter = Router();
pedidosRouter.use(autenticar);
const operar = requierePermiso('pedidos:mesa', 'pedidos:llevar');

/** Productos disponibles para pedir, con stock disponible. */
pedidosRouter.get('/catalogo', operar, async (_req, res) => {
  res.json(await pedidos.catalogo());
});

pedidosRouter.get('/:id', operar, async (req, res) => {
  res.json(await pedidos.obtenerPedido(idParam(req.params.id)));
});

pedidosRouter.put('/:id/comensales', operar, validarBody(comensalesSchema), async (req, res) => {
  res.json(await pedidos.actualizarComensales(idParam(req.params.id), req.body.cantidadComensales));
});

/** generarComanda(): registra el envío y crea las comandas de Cocina y/o Barra. */
pedidosRouter.post('/:id/comandas', operar, validarBody(enviarComandaSchema), async (req, res) => {
  res.status(201).json(await pedidos.enviarComanda(idParam(req.params.id), req.body));
});

pedidosRouter.post(
  '/:id/anular',
  requierePermiso('pedidos:anular-enviado'),
  validarBody(anularLineasSchema),
  async (req, res) => {
    res.json(await pedidos.anularLineas(idParam(req.params.id), req.body));
  },
);

pedidosRouter.post('/:id/cancelar', operar, validarBody(cancelarPedidoSchema), async (req, res) => {
  res.json(await pedidos.cancelarPedido(idParam(req.params.id), req.body.motivo, req.usuario!));
});

// ---------- /api/comandas ----------
export const comandasRouter = Router();
comandasRouter.use(autenticar, requierePermiso('comandas:entregar'));

/** Cola de comandas en orden FIFO. Filtros opcionales: ?estado=En Preparación&destino=Cocina */
comandasRouter.get('/', async (req, res) => {
  res.json(await pedidos.listarComandas(filtrosComandasSchema.parse(req.query)));
});

comandasRouter.patch('/:id/entregar', async (req, res) => {
  res.json(await pedidos.entregarComanda(idParam(req.params.id)));
});

comandasRouter.post('/:id/reimprimir', async (req, res) => {
  res.status(201).json(await pedidos.reimprimirComanda(idParam(req.params.id)));
});
