import type { EntityManager } from 'typeorm';
import { AppDataSource } from '../../config/data-source';
import { esDuplicado } from '../../utils/db-errors';
import {
  Categoria,
  ConteoFisico,
  InventarioLote,
  MovimientoInventario,
  ProductoMenu,
  Proveedor,
  type EstadoConteo,
} from '../../entities';
import type { UsuarioSesion } from '../../types/express';
import { fechaLocalISO, sumarDias } from '../../utils/fechas';
import { HttpError } from '../../utils/http-error';
import type { IngresoLoteDto, MermaDto } from './inventario.schemas';
import { verificarPrecioCubreCosto } from '../menu/precio-costo';

/** Días de anticipación para la alerta de vencimiento (pedido de don Gonzalo). */
export const DIAS_ALERTA_VENCIMIENTO = 10;

const hoy = () => fechaLocalISO();

// ======================= Resumen de stock =======================

/** Stock por producto que controla inventario: vigente, vencido, reservado, disponible y alertas. */
export async function resumenStock() {
  const filas: Record<string, unknown>[] = await AppDataSource.query(
    `SELECT p.id_producto, p.nombre, p.stock_minimo, c.nombre_categoria,
            COALESCE(SUM(CASE WHEN l.fecha_vencimiento IS NULL OR l.fecha_vencimiento >= ? THEN l.stock_actual END), 0) AS vigente,
            COALESCE(SUM(CASE WHEN l.fecha_vencimiento < ? THEN l.stock_actual END), 0) AS vencido,
            COALESCE(SUM(l.stock_actual * l.costo_unitario), 0) AS valorizado,
            MIN(CASE WHEN l.stock_actual > 0 AND l.fecha_vencimiento >= ? THEN l.fecha_vencimiento END) AS proximo_vencimiento,
            COUNT(CASE WHEN l.stock_actual > 0 THEN 1 END) AS lotes_con_stock,
            COALESCE(MAX(r.reservado), 0) AS reservado
       FROM producto_menu p
       JOIN categoria c ON c.id_categoria = p.id_categoria
       LEFT JOIN inventario_lote l ON l.id_producto = p.id_producto
       LEFT JOIN (
             -- Parte de los pedidos abiertos (pocos) en vez de recorrer todo el historial de cada producto.
             SELECT d.id_producto, SUM(d.cantidad) AS reservado
               FROM pedido pe
               JOIN comanda co ON co.id_pedido = pe.id_pedido
               JOIN detalle_pedido d ON d.id_comanda = co.id_comanda
              WHERE pe.estado_pedido = 'Abierto' AND d.estado = 'Activo'
              GROUP BY d.id_producto
            ) r ON r.id_producto = p.id_producto
      WHERE p.controla_inventario = 1
      GROUP BY p.id_producto
      ORDER BY c.nombre_categoria, p.nombre`,
    [hoy(), hoy(), hoy()],
  );
  const limite = sumarDias(hoy(), DIAS_ALERTA_VENCIMIENTO);
  return filas.map((f) => {
    const vigente = Number(f.vigente);
    const reservado = Number(f.reservado);
    const disponible = vigente - reservado;
    const proximo = f.proximo_vencimiento ? fechaComoTexto(f.proximo_vencimiento) : null;
    return {
      idProducto: Number(f.id_producto),
      nombre: f.nombre as string,
      categoria: f.nombre_categoria as string,
      stockMinimo: Number(f.stock_minimo),
      stockVigente: vigente,
      stockVencido: Number(f.vencido),
      reservado,
      disponible,
      valorizado: Number(f.valorizado),
      lotesConStock: Number(f.lotes_con_stock),
      proximoVencimiento: proximo,
      stockBajo: disponible <= Number(f.stock_minimo),
      porVencer: !!proximo && proximo <= limite,
    };
  });
}

/** MySQL devuelve DATE como string o Date según el driver: se normaliza a 'YYYY-MM-DD'. */
function fechaComoTexto(v: unknown): string {
  return v instanceof Date ? fechaLocalISO(v) : String(v).slice(0, 10);
}

// ======================= Lotes (RF-09) =======================

export async function listarLotes(f: { idProducto?: number; conStock?: boolean }) {
  const qb = AppDataSource.getRepository(InventarioLote)
    .createQueryBuilder('l')
    .innerJoinAndSelect('l.producto', 'p')
    .innerJoinAndSelect('l.proveedor', 'pr')
    .orderBy('p.nombre', 'ASC')
    .addOrderBy('CASE WHEN l.fechaVencimiento IS NULL THEN 1 ELSE 0 END', 'ASC')
    .addOrderBy('l.fechaVencimiento', 'ASC')
    .addOrderBy('l.idLote', 'ASC');
  if (f.idProducto) qb.andWhere('l.idProducto = :id', { id: f.idProducto });
  if (f.conStock) qb.andWhere('l.stockActual > 0');
  const h = hoy();
  return (await qb.getMany()).map((l) => {
    const vence = l.fechaVencimiento ? fechaComoTexto(l.fechaVencimiento) : null;
    return {
      idLote: l.idLote,
      idProducto: l.idProducto,
      producto: l.producto.nombre,
      proveedor: l.proveedor.nombreProveedor,
      nroDocumentoCompra: l.nroDocumentoCompra,
      cantidadInicial: l.cantidadInicial,
      stockActual: l.stockActual,
      costoUnitario: l.costoUnitario,
      fechaIngreso: l.fechaIngreso,
      fechaVencimiento: vence,
      vencido: !!vence && vence < h,
      diasParaVencer: vence ? Math.round((Date.parse(vence) - Date.parse(h)) / 86400000) : null,
    };
  });
}

/** Crea el producto nuevo del ingreso (controla inventario y queda disponible para la venta). */
async function crearProductoDesdeIngreso(m: EntityManager, dto: IngresoLoteDto) {
  if (!(await m.findOneBy(Categoria, { idCategoria: dto.productoIdCategoria! }))) {
    throw new HttpError(404, 'Categoría no encontrada', { productoIdCategoria: ['Categoría no encontrada'] });
  }
  const duplicado = { productoNombre: ['Ya existe un producto con ese nombre: selecciónalo en la lista'] };
  if (await m.findOneBy(ProductoMenu, { nombre: dto.productoNombre! })) {
    throw new HttpError(409, 'Ya existe un producto con ese nombre', duplicado);
  }
  try {
    return await m.save(ProductoMenu, {
      nombre: dto.productoNombre!,
      idCategoria: dto.productoIdCategoria!,
      precioVenta: dto.productoPrecioVenta!,
      controlaInventario: true,
      stockMinimo: dto.productoStockMinimo!,
      disponibilidad: true,
    });
  } catch (err) {
    if (esDuplicado(err)) throw new HttpError(409, 'Ya existe un producto con ese nombre', duplicado);
    throw err;
  }
}

/**
 * Registra el ingreso de mercadería como un lote nuevo y su movimiento de Ingreso (RF-09, RF-11).
 * Si el producto no existe, se crea en la misma transacción (o se guarda todo o nada).
 */
export async function ingresarLote(dto: IngresoLoteDto, actor: UsuarioSesion) {
  return AppDataSource.transaction(async (m) => {
    const producto = dto.idProducto
      ? await m.findOneBy(ProductoMenu, { idProducto: dto.idProducto })
      : await crearProductoDesdeIngreso(m, dto);
    if (!producto) throw new HttpError(404, 'Producto no encontrado');
    if (!producto.controlaInventario) {
      throw new HttpError(
        409,
        `${producto.nombre} no controla inventario. Actívalo en el Menú para registrar lotes`,
      );
    }
    if (dto.fechaVencimiento && dto.fechaVencimiento < hoy()) {
      throw new HttpError(400, 'La fecha de vencimiento no puede ser anterior a hoy', {
        fechaVencimiento: ['No puede ser anterior a la fecha de ingreso'],
      });
    }

    let idProveedor = dto.idProveedor;
    if (dto.nuevoProveedor) {
      const existente = await m.findOneBy(Proveedor, { nombreProveedor: dto.nuevoProveedor });
      idProveedor =
        existente?.idProveedor ??
        (await m.save(Proveedor, { nombreProveedor: dto.nuevoProveedor })).idProveedor;
    } else if (!(await m.findOneBy(Proveedor, { idProveedor }))) {
      throw new HttpError(404, 'Proveedor no encontrado');
    }

    // Después de las demás validaciones: si alerta, la transacción deshace el producto y proveedor nuevos.
    verificarPrecioCubreCosto(producto.precioVenta, dto.costoUnitario, dto.confirmarPrecioBajoCosto);

    const ahora = new Date();
    const lote = await m.save(InventarioLote, {
      idProducto: producto.idProducto,
      idProveedor: idProveedor!,
      nroDocumentoCompra: dto.nroDocumentoCompra ?? null,
      cantidadInicial: dto.cantidad,
      stockActual: dto.cantidad,
      costoUnitario: dto.costoUnitario,
      fechaIngreso: ahora,
      fechaVencimiento: dto.fechaVencimiento ?? null,
    });
    await m.insert(MovimientoInventario, {
      idLote: lote.idLote,
      idUsuario: actor.idUsuario,
      tipoMovimiento: 'Ingreso',
      motivo: 'Ingreso de mercadería',
      cantidad: dto.cantidad,
      fechaHora: ahora,
      observacion: dto.nroDocumentoCompra ? `Documento ${dto.nroDocumentoCompra}` : null,
    });
    return lote;
  });
}

async function bloquearLote(m: EntityManager, idLote: number) {
  const lote = await m.findOne(InventarioLote, { where: { idLote }, lock: { mode: 'pessimistic_write' } });
  if (!lote) throw new HttpError(404, 'Lote no encontrado');
  return lote;
}

// ======================= Mermas =======================

/** Merma de un lote: lo puede registrar cualquier rol y queda trazado quién lo hizo. */
export async function registrarMerma(dto: MermaDto, actor: UsuarioSesion) {
  return AppDataSource.transaction(async (m) => {
    const lote = await bloquearLote(m, dto.idLote);
    if (dto.cantidad > lote.stockActual) {
      throw new HttpError(409, `El lote solo tiene ${lote.stockActual} unidades`, {
        cantidad: [`Máximo ${lote.stockActual}`],
      });
    }
    await m.update(InventarioLote, lote.idLote, { stockActual: lote.stockActual - dto.cantidad });
    const r = await m.insert(MovimientoInventario, {
      idLote: lote.idLote,
      idUsuario: actor.idUsuario,
      tipoMovimiento: 'Merma',
      motivo: dto.motivo,
      cantidad: -dto.cantidad,
      fechaHora: new Date(),
      observacion: dto.observacion ?? null,
    });
    return {
      idMovimiento: Number(r.identifiers[0].idMovimiento),
      stockActual: lote.stockActual - dto.cantidad,
    };
  });
}

// ======================= Movimientos (RF-11) =======================

export async function listarMovimientos(f: {
  producto?: number;
  lote?: number;
  tipo?: string;
  desde?: string;
  hasta?: string;
  limite: number;
  soloUsuario?: number;
}) {
  const qb = AppDataSource.getRepository(MovimientoInventario)
    .createQueryBuilder('mv')
    .innerJoinAndSelect('mv.lote', 'l')
    .innerJoinAndSelect('l.producto', 'p')
    .innerJoinAndSelect('mv.usuario', 'u')
    .leftJoinAndSelect('mv.detallePedido', 'd')
    .leftJoinAndSelect('d.comanda', 'c')
    .leftJoinAndSelect('c.pedido', 'pe')
    .orderBy('mv.fechaHora', 'DESC')
    .addOrderBy('mv.idMovimiento', 'DESC')
    .take(f.limite);
  if (f.producto) qb.andWhere('l.idProducto = :p', { p: f.producto });
  if (f.lote) qb.andWhere('mv.idLote = :l', { l: f.lote });
  if (f.tipo) qb.andWhere('mv.tipoMovimiento = :t', { t: f.tipo });
  if (f.desde) qb.andWhere('mv.fechaHora >= :desde', { desde: `${f.desde} 00:00:00` });
  if (f.hasta) qb.andWhere('mv.fechaHora <= :hasta', { hasta: `${f.hasta} 23:59:59` });
  if (f.soloUsuario) qb.andWhere('mv.idUsuario = :u', { u: f.soloUsuario });
  return (await qb.getMany()).map((mv) => ({
    idMovimiento: mv.idMovimiento,
    fechaHora: mv.fechaHora,
    tipoMovimiento: mv.tipoMovimiento,
    cantidad: mv.cantidad,
    motivo: mv.motivo,
    observacion: mv.observacion,
    idLote: mv.idLote,
    producto: mv.lote.producto.nombre,
    usuario: mv.usuario.nombre,
    numeroPedido: mv.detallePedido?.comanda.pedido.numeroPedido ?? null,
    valor: Math.abs(mv.cantidad) * mv.lote.costoUnitario,
  }));
}

// ======================= Faltantes de descuento al cobrar =======================

/**
 * Líneas vendidas cuyo descuento de stock quedó incompleto (no había stock no vencido al cobrar).
 * Se calculan, no se guardan: cantidad vendida − unidades descontadas en sus movimientos de Venta.
 * Solo cuentan productos que ya tenían lotes registrados al momento de la venta.
 */
export async function faltantes() {
  const filas: Record<string, unknown>[] = await AppDataSource.query(
    `SELECT d.id_detalle_pedido, d.id_producto, prod.nombre, d.cantidad, v.id_venta, v.fecha_hora_pago, p.numero_pedido,
            COALESCE(-(SELECT SUM(mv.cantidad) FROM movimiento_inventario mv
                        WHERE mv.id_detalle_pedido = d.id_detalle_pedido AND mv.tipo_movimiento = 'Venta'), 0) AS descontado
       FROM detalle_pedido d
       JOIN comanda c ON c.id_comanda = d.id_comanda
       JOIN pedido p ON p.id_pedido = c.id_pedido
       JOIN venta v ON v.id_pedido = p.id_pedido
       JOIN producto_menu prod ON prod.id_producto = d.id_producto
      WHERE d.estado = 'Activo' AND prod.controla_inventario = 1
        AND EXISTS (SELECT 1 FROM inventario_lote l WHERE l.id_producto = d.id_producto AND l.fecha_ingreso <= v.fecha_hora_pago)
     HAVING descontado < d.cantidad
      ORDER BY v.fecha_hora_pago DESC`,
  );
  return filas.map((f) => ({
    idDetallePedido: Number(f.id_detalle_pedido),
    idProducto: Number(f.id_producto),
    producto: f.nombre as string,
    idVenta: Number(f.id_venta),
    numeroPedido: Number(f.numero_pedido),
    fechaHoraPago: f.fecha_hora_pago,
    vendido: Number(f.cantidad),
    descontado: Number(f.descontado),
    pendiente: Number(f.cantidad) - Number(f.descontado),
  }));
}

/**
 * Regulariza un faltante descontando desde un lote elegido (se permiten lotes vencidos: es lo que
 * realmente se usó). Queda como movimiento de Venta de esa misma línea.
 */
export async function regularizarFaltante(
  d: { idDetallePedido: number; idLote: number; cantidad: number },
  actor: UsuarioSesion,
) {
  return AppDataSource.transaction(async (m) => {
    const pendiente = (await faltantes()).find((f) => f.idDetallePedido === d.idDetallePedido);
    if (!pendiente) throw new HttpError(409, 'Esa línea no tiene faltante por regularizar');
    if (d.cantidad > pendiente.pendiente)
      throw new HttpError(400, `Solo faltan ${pendiente.pendiente} unidades`);
    const lote = await bloquearLote(m, d.idLote);
    if (lote.idProducto !== pendiente.idProducto)
      throw new HttpError(400, 'El lote no es del producto vendido');
    if (d.cantidad > lote.stockActual)
      throw new HttpError(409, `El lote solo tiene ${lote.stockActual} unidades`);

    await m.update(InventarioLote, lote.idLote, { stockActual: lote.stockActual - d.cantidad });
    const previo = await m.findOneBy(MovimientoInventario, {
      idDetallePedido: d.idDetallePedido,
      idLote: d.idLote,
    });
    const nota = `Regularizado por ${actor.nombre}`;
    if (previo) {
      // Un movimiento por línea y lote (índice único): se acumula en el existente.
      await m.update(MovimientoInventario, previo.idMovimiento, {
        cantidad: previo.cantidad - d.cantidad,
        observacion: nota,
      });
    } else {
      await m.insert(MovimientoInventario, {
        idLote: d.idLote,
        idDetallePedido: d.idDetallePedido,
        idUsuario: actor.idUsuario,
        tipoMovimiento: 'Venta',
        motivo: 'Venta',
        cantidad: -d.cantidad,
        fechaHora: new Date(),
        observacion: nota,
      });
    }
    return { pendiente: pendiente.pendiente - d.cantidad };
  });
}

// ======================= Alertas =======================

/**
 * Alerta de stock bajo leída desde la vista ALERTA_STOCK de MySQL
 * (diccionario de datos, sección 6: "Es vista, no tabla").
 */
export async function stockBajo() {
  const filas: Record<string, unknown>[] = await AppDataSource.query(
    `SELECT id_producto, nombre, nombre_categoria, stock_minimo, stock_vigente, reservado, stock_disponible
       FROM alerta_stock ORDER BY nombre_categoria, nombre`,
  );
  return filas.map((f) => ({
    idProducto: Number(f.id_producto),
    nombre: String(f.nombre),
    categoria: String(f.nombre_categoria),
    stockMinimo: Number(f.stock_minimo),
    stockVigente: Number(f.stock_vigente),
    reservado: Number(f.reservado),
    disponible: Number(f.stock_disponible),
  }));
}

/** Alertas de stock (RF-11/RF-12): bajo el mínimo, por vencer (≤10 días) y vencidos con stock. */
export async function alertasStock() {
  const limite = sumarDias(hoy(), DIAS_ALERTA_VENCIMIENTO);
  const [bajo, lotes] = await Promise.all([stockBajo(), listarLotes({ conStock: true })]);
  return {
    stockBajo: bajo,
    porVencer: lotes.filter((l) => l.fechaVencimiento && !l.vencido && l.fechaVencimiento <= limite),
    vencidos: lotes.filter((l) => l.vencido),
  };
}

/**
 * Alertas de la pantalla de Inventario: las de stock más los faltantes por regularizar.
 * Los faltantes recorren el historial de ventas, por eso los reportes usan solo alertasStock().
 */
export async function alertas() {
  const [stock, pendientes] = await Promise.all([alertasStock(), faltantes()]);
  return { ...stock, faltantes: pendientes };
}

// ======================= Conteo físico (RF-15) =======================

const aDtoConteo = (c: ConteoFisico) => ({
  idConteo: c.idConteo,
  idLote: c.idLote,
  producto: c.lote.producto.nombre,
  cantidadInicialLote: c.lote.cantidadInicial,
  stockActualLote: c.lote.stockActual,
  fechaHora: c.fechaHora,
  usuario: c.usuario.nombre,
  stockSistema: c.stockSistema,
  cantidadContada: c.cantidadContada,
  diferencia: c.diferencia,
  estado: c.estado,
  idMovimientoAjuste: c.idMovimientoAjuste,
});

async function cargarConteo(m: EntityManager, idConteo: number) {
  const c = await m.findOne(ConteoFisico, {
    where: { idConteo },
    relations: { lote: { producto: true }, usuario: true },
  });
  if (!c) throw new HttpError(404, 'Conteo no encontrado');
  return c;
}

/** Registra lo contado y lo compara con el sistema. Sin diferencia, queda cerrado de inmediato. */
export async function registrarConteo(d: { idLote: number; cantidadContada: number }, actor: UsuarioSesion) {
  return AppDataSource.transaction(async (m) => {
    const lote = await bloquearLote(m, d.idLote);
    const diferencia = d.cantidadContada - lote.stockActual;
    const c = await m.save(ConteoFisico, {
      idLote: d.idLote,
      idUsuario: actor.idUsuario,
      fechaHora: new Date(),
      stockSistema: lote.stockActual,
      cantidadContada: d.cantidadContada,
      diferencia,
      estado: diferencia === 0 ? 'Sin Diferencia' : 'Pendiente',
    });
    return aDtoConteo(await cargarConteo(m, c.idConteo));
  });
}

export async function listarConteos(estado?: EstadoConteo) {
  const conteos = await AppDataSource.getRepository(ConteoFisico).find({
    where: estado ? { estado } : {},
    relations: { lote: { producto: true }, usuario: true },
    order: { fechaHora: 'DESC', idConteo: 'DESC' },
    take: 100,
  });
  return conteos.map(aDtoConteo);
}

/**
 * Confirma el ajuste de un conteo con diferencia (Admin o Jefe, con motivo).
 * Se aplica la diferencia registrada sobre el stock actual (si hubo ventas después del conteo,
 * se respetan). El resultado se limita a [0, cantidad inicial]: el exceso debe ingresarse como lote nuevo.
 */
export async function confirmarAjuste(idConteo: number, motivo: string, actor: UsuarioSesion) {
  return AppDataSource.transaction(async (m) => {
    await m.findOne(ConteoFisico, { where: { idConteo }, lock: { mode: 'pessimistic_write' } });
    const c = await cargarConteo(m, idConteo);
    if (c.estado !== 'Pendiente') throw new HttpError(409, `El conteo ya está ${c.estado.toLowerCase()}`);
    const lote = await bloquearLote(m, c.idLote);

    const deseado = lote.stockActual + c.diferencia;
    const nuevo = Math.min(Math.max(deseado, 0), lote.cantidadInicial);
    const aplicado = nuevo - lote.stockActual;
    const excedente = Math.max(0, deseado - lote.cantidadInicial);

    let idMovimiento: number | null = null;
    if (aplicado !== 0) {
      await m.update(InventarioLote, lote.idLote, { stockActual: nuevo });
      const r = await m.insert(MovimientoInventario, {
        idLote: lote.idLote,
        idUsuario: actor.idUsuario,
        tipoMovimiento: 'Ajuste',
        motivo,
        cantidad: aplicado,
        fechaHora: new Date(),
        observacion: `Conteo físico N° ${c.idConteo}: contado ${c.cantidadContada}, sistema ${c.stockSistema}`,
      });
      idMovimiento = Number(r.identifiers[0].idMovimiento);
    }
    await m.update(ConteoFisico, idConteo, { estado: 'Ajustado', idMovimientoAjuste: idMovimiento });
    return { conteo: aDtoConteo(await cargarConteo(m, idConteo)), aplicado, excedente };
  });
}

export async function descartarConteo(idConteo: number) {
  return AppDataSource.transaction(async (m) => {
    const c = await cargarConteo(m, idConteo);
    if (c.estado !== 'Pendiente') throw new HttpError(409, `El conteo ya está ${c.estado.toLowerCase()}`);
    await m.update(ConteoFisico, idConteo, { estado: 'Descartado' });
    return aDtoConteo(await cargarConteo(m, idConteo));
  });
}

/** Lotes con stock para elegir en mermas y conteos (incluye vencidos). */
export const lotesConStock = (idProducto?: number) => listarLotes({ idProducto, conStock: true });
