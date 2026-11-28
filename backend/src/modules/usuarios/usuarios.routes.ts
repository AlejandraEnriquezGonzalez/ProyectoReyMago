import { Router } from 'express';
import { autenticar, requierePermiso } from '../../middlewares/auth';
import { idParam, validarBody } from '../../middlewares/validar';
import {
  actualizarUsuarioSchema,
  crearUsuarioSchema,
  estadoSchema,
  resetPasswordSchema,
} from './usuarios.schemas';
import * as usuarios from './usuarios.service';

/** RF-14: gestión de trabajadores, solo Administrador. */
export const usuariosRouter = Router();
usuariosRouter.use(autenticar, requierePermiso('usuarios:gestionar'));

usuariosRouter.get('/', async (req, res) => {
  const { q, rol, estado } = req.query;
  res.json(
    await usuarios.listar({
      q: typeof q === 'string' && q.trim() ? q.trim() : undefined,
      rol: typeof rol === 'string' && rol ? rol : undefined,
      estado: estado === 'true' ? true : estado === 'false' ? false : undefined,
    }),
  );
});

usuariosRouter.get('/:id', async (req, res) => {
  res.json(await usuarios.obtener(idParam(req.params.id)));
});

usuariosRouter.post('/', validarBody(crearUsuarioSchema), async (req, res) => {
  res.status(201).json(await usuarios.crear(req.body));
});

usuariosRouter.put('/:id', validarBody(actualizarUsuarioSchema), async (req, res) => {
  res.json(await usuarios.actualizar(idParam(req.params.id), req.body, req.usuario!.idUsuario));
});

usuariosRouter.patch('/:id/estado', validarBody(estadoSchema), async (req, res) => {
  res.json(await usuarios.cambiarEstado(idParam(req.params.id), req.body.estado, req.usuario!.idUsuario));
});

usuariosRouter.put('/:id/password', validarBody(resetPasswordSchema), async (req, res) => {
  await usuarios.restablecerPassword(idParam(req.params.id), req.body.password);
  res.status(204).end();
});

/** GET /api/roles — lista de roles (para formularios). */
export const rolesRouter = Router();
rolesRouter.get('/', autenticar, requierePermiso('usuarios:gestionar'), async (_req, res) => {
  res.json(await usuarios.listarRoles());
});
