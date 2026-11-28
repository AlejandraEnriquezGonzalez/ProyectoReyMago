import { Router } from 'express';
import { autenticar, requierePermiso } from '../../middlewares/auth';
import { idParam, validarBody } from '../../middlewares/validar';
import {
  actualizarCategoriaSchema,
  actualizarProductoSchema,
  categoriaSchema,
  crearProductoSchema,
  disponibilidadSchema,
  proveedorSchema,
} from './menu.schemas';
import * as menu from './menu.service';

const gestionar = requierePermiso('menu:gestionar');

// ---------- /api/categorias ----------
export const categoriasRouter = Router();
categoriasRouter.use(autenticar);

categoriasRouter.get('/', requierePermiso('menu:ver'), async (_req, res) => {
  res.json(await menu.listarCategorias());
});
categoriasRouter.post('/', gestionar, validarBody(categoriaSchema), async (req, res) => {
  res.status(201).json(await menu.crearCategoria(req.body));
});
categoriasRouter.put('/:id', gestionar, validarBody(actualizarCategoriaSchema), async (req, res) => {
  res.json(await menu.actualizarCategoria(idParam(req.params.id), req.body));
});
categoriasRouter.delete('/:id', gestionar, async (req, res) => {
  await menu.eliminarCategoria(idParam(req.params.id));
  res.status(204).end();
});

// ---------- /api/productos ----------
export const productosRouter = Router();
productosRouter.use(autenticar);

productosRouter.get('/', requierePermiso('menu:ver'), async (req, res) => {
  const { q, categoria, disponibilidad } = req.query;
  res.json(
    await menu.listarProductos({
      q: typeof q === 'string' && q.trim() ? q.trim() : undefined,
      idCategoria: Number(categoria) > 0 ? Number(categoria) : undefined,
      disponibilidad: disponibilidad === 'true' ? true : disponibilidad === 'false' ? false : undefined,
    }),
  );
});
productosRouter.get('/:id', requierePermiso('menu:ver'), async (req, res) => {
  res.json(await menu.obtenerProducto(idParam(req.params.id)));
});
productosRouter.post('/', gestionar, validarBody(crearProductoSchema), async (req, res) => {
  res.status(201).json(await menu.crearProducto(req.body));
});
productosRouter.put('/:id', gestionar, validarBody(actualizarProductoSchema), async (req, res) => {
  res.json(await menu.actualizarProducto(idParam(req.params.id), req.body));
});
productosRouter.patch(
  '/:id/disponibilidad',
  gestionar,
  validarBody(disponibilidadSchema),
  async (req, res) => {
    res.json(await menu.cambiarDisponibilidad(idParam(req.params.id), req.body.disponibilidad));
  },
);

// ---------- /api/proveedores ----------
// Los usa quien registra lotes (Administrador y Jefe de Local).
export const proveedoresRouter = Router();
proveedoresRouter.use(autenticar, requierePermiso('inventario:gestionar', 'menu:gestionar'));

proveedoresRouter.get('/', async (_req, res) => {
  res.json(await menu.listarProveedores());
});
proveedoresRouter.post('/', validarBody(proveedorSchema), async (req, res) => {
  res.status(201).json(await menu.crearProveedor(req.body.nombreProveedor));
});
proveedoresRouter.put('/:id', validarBody(proveedorSchema), async (req, res) => {
  res.json(await menu.actualizarProveedor(idParam(req.params.id), req.body.nombreProveedor));
});
