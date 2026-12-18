import { AppDataSource } from '../../config/data-source';
import { Categoria, InventarioLote, ProductoMenu, Proveedor, type Destino } from '../../entities';
import { esDuplicado } from '../../utils/db-errors';
import { HttpError } from '../../utils/http-error';
import type { ActualizarProductoDto, CrearProductoDto } from './menu.schemas';
import { costoReferencia, verificarPrecioCubreCosto } from './precio-costo';

const categorias = () => AppDataSource.getRepository(Categoria);
const productos = () => AppDataSource.getRepository(ProductoMenu);
const proveedores = () => AppDataSource.getRepository(Proveedor);

/** Traduce el error de índice único de MySQL a un 409 con el mensaje bajo el campo indicado. */
function conflictoSiDuplicado(mensaje: string, campo?: string) {
  return (err: unknown): never => {
    if (esDuplicado(err)) throw new HttpError(409, mensaje, campo ? { [campo]: [mensaje] } : undefined);
    throw err;
  };
}

// ---------------- Categorías ----------------

export async function listarCategorias() {
  const [filas, conteos] = await Promise.all([
    categorias().find({ order: { nombreCategoria: 'ASC' } }),
    productos()
      .createQueryBuilder('p')
      .select('p.idCategoria', 'idCategoria')
      .addSelect('COUNT(*)', 'cantidad')
      .groupBy('p.idCategoria')
      .getRawMany<{ idCategoria: number; cantidad: string }>(),
  ]);
  const porCategoria = new Map(conteos.map((c) => [Number(c.idCategoria), Number(c.cantidad)]));
  return filas.map((c) => ({ ...c, cantidadProductos: porCategoria.get(c.idCategoria) ?? 0 }));
}

async function buscarCategoria(idCategoria: number) {
  const c = await categorias().findOneBy({ idCategoria });
  if (!c) throw new HttpError(404, 'Categoría no encontrada');
  return c;
}

const MSG_CATEGORIA_DUP = 'Ya existe una categoría con ese nombre';

export async function crearCategoria(datos: { nombreCategoria: string; impresoraDestino: Destino }) {
  return categorias()
    .save(categorias().create(datos))
    .catch(conflictoSiDuplicado(MSG_CATEGORIA_DUP, 'nombreCategoria'));
}

export async function actualizarCategoria(
  idCategoria: number,
  datos: Partial<{ nombreCategoria: string; impresoraDestino: Destino }>,
) {
  await buscarCategoria(idCategoria);
  await categorias()
    .update(idCategoria, datos)
    .catch(conflictoSiDuplicado(MSG_CATEGORIA_DUP, 'nombreCategoria'));
  return buscarCategoria(idCategoria);
}

/** Solo se puede eliminar una categoría sin productos (los productos no se borran). */
export async function eliminarCategoria(idCategoria: number) {
  await buscarCategoria(idCategoria);
  if (await productos().countBy({ idCategoria })) {
    throw new HttpError(
      409,
      'No se puede eliminar: la categoría tiene productos. Muévelos a otra categoría primero',
    );
  }
  await categorias().delete(idCategoria);
}

// ---------------- Productos ----------------

export interface FiltrosProductos {
  q?: string;
  idCategoria?: number;
  disponibilidad?: boolean;
}

const aDto = (p: ProductoMenu) => ({
  idProducto: p.idProducto,
  nombre: p.nombre,
  idCategoria: p.idCategoria,
  categoria: p.categoria.nombreCategoria,
  impresoraDestino: p.categoria.impresoraDestino,
  precioVenta: p.precioVenta,
  controlaInventario: p.controlaInventario,
  stockMinimo: p.stockMinimo,
  disponibilidad: p.disponibilidad,
});
export type ProductoDto = ReturnType<typeof aDto>;

export async function listarProductos(f: FiltrosProductos = {}): Promise<ProductoDto[]> {
  const qb = productos()
    .createQueryBuilder('p')
    .innerJoinAndSelect('p.categoria', 'c')
    .orderBy('c.nombreCategoria', 'ASC')
    .addOrderBy('p.nombre', 'ASC');
  if (f.q) qb.andWhere('p.nombre LIKE :q', { q: `%${f.q}%` });
  if (f.idCategoria) qb.andWhere('p.idCategoria = :c', { c: f.idCategoria });
  if (f.disponibilidad !== undefined) qb.andWhere('p.disponibilidad = :d', { d: f.disponibilidad });
  return (await qb.getMany()).map(aDto);
}

async function buscarProducto(idProducto: number) {
  const p = await productos().findOne({ where: { idProducto }, relations: { categoria: true } });
  if (!p) throw new HttpError(404, 'Producto no encontrado');
  return p;
}

export const obtenerProducto = async (id: number) => aDto(await buscarProducto(id));

const MSG_PRODUCTO_DUP = 'Ya existe un producto con ese nombre';

export async function crearProducto(dto: CrearProductoDto) {
  await buscarCategoria(dto.idCategoria);
  const nuevo = await productos()
    .save(productos().create({ ...dto, stockMinimo: dto.controlaInventario ? dto.stockMinimo! : null }))
    .catch(conflictoSiDuplicado(MSG_PRODUCTO_DUP, 'nombre'));
  return obtenerProducto(nuevo.idProducto);
}

/** Stock total en lotes del producto (vencidos incluidos: siguen siendo existencias a regularizar). */
async function stockEnLotes(idProducto: number): Promise<number> {
  const r = await AppDataSource.getRepository(InventarioLote)
    .createQueryBuilder('l')
    .select('COALESCE(SUM(l.stockActual), 0)', 'total')
    .where('l.idProducto = :idProducto', { idProducto })
    .getRawOne<{ total: string }>();
  return Number(r?.total ?? 0);
}

/**
 * Cambiar el precio no afecta pedidos ya registrados: cada línea guarda su propio precio (RF-05).
 */
export async function actualizarProducto(idProducto: number, dto: ActualizarProductoDto) {
  const actual = await buscarProducto(idProducto);
  if (dto.idCategoria) await buscarCategoria(dto.idCategoria);

  const controla = dto.controlaInventario ?? actual.controlaInventario;
  const stockMinimo = dto.stockMinimo !== undefined ? dto.stockMinimo : actual.stockMinimo;
  if (controla && (stockMinimo === null || stockMinimo === undefined)) {
    throw new HttpError(400, 'Datos inválidos', {
      stockMinimo: ['Indica el stock mínimo para los productos que controlan inventario'],
    });
  }
  if (actual.controlaInventario && !controla && (await stockEnLotes(idProducto)) > 0) {
    throw new HttpError(
      409,
      'No se puede desactivar el control de inventario mientras el producto tenga stock en lotes. Regulariza el stock primero',
    );
  }

  // Solo al cambiar el precio: editar otros datos de un producto no vuelve a alertar.
  const { confirmarPrecioBajoCosto, ...cambios } = dto;
  if (controla && cambios.precioVenta !== undefined && cambios.precioVenta !== actual.precioVenta) {
    const costo = await costoReferencia(AppDataSource.manager, idProducto);
    if (costo !== null) verificarPrecioCubreCosto(cambios.precioVenta, costo, confirmarPrecioBajoCosto);
  }

  await productos()
    .update(idProducto, { ...cambios, stockMinimo: controla ? stockMinimo : null })
    .catch(conflictoSiDuplicado(MSG_PRODUCTO_DUP, 'nombre'));
  return obtenerProducto(idProducto);
}

/** Los productos no se borran: se marcan no disponibles para conservar el historial. */
export async function cambiarDisponibilidad(idProducto: number, disponibilidad: boolean) {
  await buscarProducto(idProducto);
  await productos().update(idProducto, { disponibilidad });
  return obtenerProducto(idProducto);
}

// ---------------- Proveedores ----------------

export const listarProveedores = () => proveedores().find({ order: { nombreProveedor: 'ASC' } });

const MSG_PROVEEDOR_DUP = 'Ya existe un proveedor con ese nombre';

export async function crearProveedor(nombreProveedor: string) {
  return proveedores()
    .save(proveedores().create({ nombreProveedor }))
    .catch(conflictoSiDuplicado(MSG_PROVEEDOR_DUP, 'nombreProveedor'));
}

export async function actualizarProveedor(idProveedor: number, nombreProveedor: string) {
  if (!(await proveedores().findOneBy({ idProveedor }))) throw new HttpError(404, 'Proveedor no encontrado');
  await proveedores()
    .update(idProveedor, { nombreProveedor })
    .catch(conflictoSiDuplicado(MSG_PROVEEDOR_DUP, 'nombreProveedor'));
  return proveedores().findOneByOrFail({ idProveedor });
}
