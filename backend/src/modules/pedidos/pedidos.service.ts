import { In, type EntityManager } from 'typeorm';
import { AppDataSource } from '../../config/data-source';
import {
  Comanda,
  DetallePedido,
  Mesa,
  Pedido,
  ProductoMenu,
  type Destino,
  type EstadoComanda,
} from '../../entities';
import { tienePermiso } from '../../auth/permisos';
import type { UsuarioSesion } from '../../types/express';
import { esDuplicado } from '../../utils/db-errors';
import { fechaLocalISO } from '../../utils/fechas';
import { HttpError } from '../../utils/http-error';
import { ivaDesde, propinaSugerida } from '../../utils/money';
import { encolarTicket, type ItemTicket } from '../impresion/tickets';
import { bloquearProductos, stockDisponible } from '../inventario/stock';
import type { AnularLineasDto, EnviarComandaDto } from './pedidos.schemas';

/** Roles que operan el local completo; si abren una mesa, queda vinculada a Caja. */
const esRolSuperior = (u: UsuarioSesion) => u.rol !== 'Garzón';

// ======================= Consulta =======================

export async function cargarPedido(m: EntityManager, idPedido: number, bloquear = false) {
  // Primero se bloquea solo la fila del pedido (FOR UPDATE) y luego se cargan sus relaciones.
  if (bloquear) await m.findOne(Pedido, { where: { idPedido }, lock: { mode: 'pessimistic_write' } });
  const pedido = await m.findOne(Pedido, { where: { idPedido }, relations: { usuario: true, mesa: true } });
  if (!pedido) throw new HttpError(404, 'Pedido no encontrado');
  return pedido;
}

/** Detalle completo del pedido: comandas, líneas y totales (IVA incluido, RF-06). */
export async function obtenerPedido(idPedido: number, m: EntityManager = AppDataSource.manager) {
  const pedido = await cargarPedido(m, idPedido);
  const comandas = await m.find(Comanda, {
    where: { idPedido },
    relations: { detalles: { producto: true } },
    order: { fechaHoraEnvio: 'ASC', idComanda: 'ASC', detalles: { idDetallePedido: 'ASC' } },
  });

  let bruto = 0;
  const comandasDto = comandas.map((c) => ({
    idComanda: c.idComanda,
    destino: c.destino,
    estadoPreparacion: c.estadoPreparacion,
    fechaHoraEnvio: c.fechaHoraEnvio,
    observacion: c.observacion,
    detalles: c.detalles.map((d) => {
      const subtotal = d.cantidad * d.precioUnitarioCobrado;
      if (d.estado === 'Activo') bruto += subtotal;
      return {
        idDetallePedido: d.idDetallePedido,
        idProducto: d.idProducto,
        producto: d.producto.nombre,
        cantidad: d.cantidad,
        precioUnitarioCobrado: d.precioUnitarioCobrado,
        subtotal,
        estado: d.estado,
      };
    }),
  }));
  const { neto, iva } = ivaDesde(bruto);

  return {
    idPedido: pedido.idPedido,
    numeroPedido: pedido.numeroPedido,
    tipoPedido: pedido.tipoPedido,
    estadoPedido: pedido.estadoPedido,
    mesa: pedido.mesa
      ? {
          idMesa: pedido.mesa.idMesa,
          ubicacion: pedido.mesa.ubicacion,
          capacidadPersonas: pedido.mesa.capacidadPersonas,
        }
      : null,
    responsable: { idUsuario: pedido.usuario.idUsuario, nombre: pedido.usuario.nombre },
    vinculadoCaja: pedido.vinculadoCaja,
    cantidadComensales: pedido.cantidadComensales,
    fechaHoraApertura: pedido.fechaHoraApertura,
    fechaHoraCierre: pedido.fechaHoraCierre,
    comandas: comandasDto,
    comandasPendientes: comandas.filter((c) => c.estadoPreparacion === 'En Preparación').length,
    totales: { bruto, neto, iva, propinaSugerida: propinaSugerida(bruto) },
  };
}
export type PedidoDetalle = Awaited<ReturnType<typeof obtenerPedido>>;

export async function pedidoAbiertoDeMesa(idMesa: number) {
  const pedido = await AppDataSource.getRepository(Pedido).findOneBy({ idMesa, estadoPedido: 'Abierto' });
  if (!pedido) throw new HttpError(404, 'La mesa no tiene un pedido abierto');
  return obtenerPedido(pedido.idPedido);
}

/** Productos disponibles para pedir, con su stock disponible si controlan inventario. */
export async function catalogo() {
  const productos = await AppDataSource.getRepository(ProductoMenu).find({
    where: { disponibilidad: true },
    relations: { categoria: true },
    order: { categoria: { nombreCategoria: 'ASC' }, nombre: 'ASC' },
  });
  const stock = await stockDisponible(
    AppDataSource.manager,
    productos.filter((p) => p.controlaInventario).map((p) => p.idProducto),
  );
  return productos.map((p) => ({
    idProducto: p.idProducto,
    nombre: p.nombre,
    idCategoria: p.idCategoria,
    categoria: p.categoria.nombreCategoria,
    impresoraDestino: p.categoria.impresoraDestino,
    precioVenta: p.precioVenta,
    controlaInventario: p.controlaInventario,
    stockDisponible: p.controlaInventario ? Math.max(0, stock.get(p.idProducto) ?? 0) : null,
  }));
}

// ======================= Apertura =======================

/**
 * Siguiente número visible del día (correlativo diario, America/Santiago).
 * Primero toma el candado de CONFIGURACION: así los pedidos que se abren a la vez esperan su turno
 * en vez de chocar en los bloqueos de rango de MAX(...) FOR UPDATE (deadlock, visto en la prueba de carga).
 */
export async function siguienteNumeroPedido(m: EntityManager): Promise<number> {
  await m.query(`SELECT clave FROM configuracion WHERE clave = 'candado_numero_pedido' FOR UPDATE`);
  const [fila] = await m.query(
    'SELECT COALESCE(MAX(numero_pedido), 0) + 1 AS n FROM pedido WHERE fecha_operacion = ? FOR UPDATE',
    [fechaLocalISO()],
  );
  return Number(fila.n);
}

/**
 * RF-02/RF-03: abre la mesa (queda Ocupada) y crea su pedido.
 * Si la abre Administrador, Jefe de Local o Cajero, el pedido queda vinculado a Caja.
 */
/** Ejecuta la transacción y la reintenta si dos pedidos simultáneos calcularon el mismo número del día. */
export async function conReintentoNumero<T>(fn: () => Promise<T>): Promise<T> {
  for (let intento = 1; ; intento++) {
    try {
      return await fn();
    } catch (err) {
      if (esDuplicado(err, 'uq_pedido_numero_diario') && intento < 3) continue;
      throw err;
    }
  }
}

export async function abrirMesa(idMesa: number, cantidadComensales: number, actor: UsuarioSesion) {
  const idPedido = await conReintentoNumero(() =>
    AppDataSource.transaction(async (m) => {
      const mesa = await m.findOne(Mesa, { where: { idMesa }, lock: { mode: 'pessimistic_write' } });
      if (!mesa) throw new HttpError(404, 'Mesa no encontrada');
      if (mesa.estado !== 'Disponible') throw new HttpError(409, `La mesa ${idMesa} ya está ocupada`);
      if (cantidadComensales > mesa.capacidadPersonas) {
        throw new HttpError(
          400,
          `La mesa ${idMesa} tiene capacidad para ${mesa.capacidadPersonas} personas`,
          {
            cantidadComensales: [`Máximo ${mesa.capacidadPersonas} comensales para esta mesa`],
          },
        );
      }
      const pedido = await m.save(Pedido, {
        numeroPedido: await siguienteNumeroPedido(m),
        tipoPedido: 'Mesa',
        idMesa,
        idUsuario: actor.idUsuario,
        vinculadoCaja: esRolSuperior(actor),
        cantidadComensales,
        estadoPedido: 'Abierto',
        fechaHoraApertura: new Date(),
      });
      await m.update(Mesa, idMesa, { estado: 'Ocupada', idUsuario: actor.idUsuario });
      return pedido.idPedido;
    }),
  );
  return obtenerPedido(idPedido);
}

export async function actualizarComensales(idPedido: number, cantidadComensales: number) {
  await AppDataSource.transaction(async (m) => {
    const pedido = await cargarPedido(m, idPedido, true);
    if (pedido.estadoPedido !== 'Abierto') throw new HttpError(409, 'El pedido ya está cerrado');
    if (pedido.mesa && cantidadComensales > pedido.mesa.capacidadPersonas) {
      throw new HttpError(400, `Máximo ${pedido.mesa.capacidadPersonas} comensales para esta mesa`, {
        cantidadComensales: [`Máximo ${pedido.mesa.capacidadPersonas} comensales para esta mesa`],
      });
    }
    await m.update(Pedido, idPedido, { cantidadComensales });
  });
  return obtenerPedido(idPedido);
}

// ======================= generarComanda (RF-03, RF-04, RF-05) =======================

/**
 * Registra un envío de productos y genera las comandas:
 *  1. Agrupa cantidades por producto y valida que estén disponibles.
 *  2. Bloquea los productos y verifica stock disponible (se bloquea si no alcanza).
 *  3. Separa las líneas por CATEGORIA.Impresora_Destino → una comanda para Cocina y otra para Barra.
 *  4. Copia el precio vigente a Precio_Unitario_Cobrado (RF-05).
 *  5. Encola un ticket por comanda para el agente de impresión (RF-04).
 * Todo ocurre en una sola transacción: o se registra el envío completo o nada.
 */
export async function generarComanda(
  m: EntityManager,
  pedido: Pedido & { usuario: { nombre: string } },
  dto: EnviarComandaDto,
) {
  if (pedido.estadoPedido !== 'Abierto') throw new HttpError(409, 'El pedido ya está cerrado');

  const cantidades = new Map<number, number>();
  for (const it of dto.items)
    cantidades.set(it.idProducto, (cantidades.get(it.idProducto) ?? 0) + it.cantidad);
  const ids = [...cantidades.keys()];

  const productos = await bloquearProductos(m, ids);
  const porId = new Map(productos.map((p) => [p.idProducto, p]));
  const faltantes = ids.filter((id) => !porId.has(id));
  if (faltantes.length) throw new HttpError(404, `Producto no encontrado (id ${faltantes.join(', ')})`);
  const noDisponibles = productos.filter((p) => !p.disponibilidad);
  if (noDisponibles.length) {
    throw new HttpError(409, `No disponible para la venta: ${noDisponibles.map((p) => p.nombre).join(', ')}`);
  }

  const inventariables = productos.filter((p) => p.controlaInventario).map((p) => p.idProducto);
  const stock = await stockDisponible(m, inventariables);
  const sinStock = inventariables
    .filter((id) => cantidades.get(id)! > (stock.get(id) ?? 0))
    .map((id) => `${porId.get(id)!.nombre} (disponibles: ${Math.max(0, stock.get(id) ?? 0)})`);
  if (sinStock.length) throw new HttpError(409, `Stock insuficiente: ${sinStock.join('; ')}`, { sinStock });

  const porDestino = new Map<Destino, number[]>();
  for (const id of ids) {
    const destino = porId.get(id)!.categoria.impresoraDestino;
    porDestino.set(destino, [...(porDestino.get(destino) ?? []), id]);
  }

  const ahora = new Date();
  const creadas: Comanda[] = [];
  for (const destino of ['Cocina', 'Barra'] as const) {
    const idsDestino = porDestino.get(destino);
    if (!idsDestino) continue;
    const comanda = await m.save(Comanda, {
      idPedido: pedido.idPedido,
      destino,
      estadoPreparacion: 'En Preparación',
      fechaHoraEnvio: ahora,
      observacion: dto.observacion ?? null,
    });
    const items: ItemTicket[] = [];
    for (const id of idsDestino) {
      const p = porId.get(id)!;
      await m.save(DetallePedido, {
        idComanda: comanda.idComanda,
        idProducto: id,
        cantidad: cantidades.get(id)!,
        precioUnitarioCobrado: p.precioVenta,
        estado: 'Activo',
      });
      items.push({ cantidad: cantidades.get(id)!, producto: p.nombre });
    }
    await encolarTicket(m, { tipo: 'Comanda', pedido, comanda, items });
    creadas.push(comanda);
  }
  return creadas;
}

export async function enviarComanda(idPedido: number, dto: EnviarComandaDto) {
  await AppDataSource.transaction(async (m) => {
    const pedido = await cargarPedido(m, idPedido, true);
    await generarComanda(m, pedido, dto);
  });
  return obtenerPedido(idPedido);
}

// ======================= Anulaciones =======================

/**
 * Anula líneas ya enviadas (total o parcialmente). La línea no se borra: pasa a Cancelado.
 * Si la comanda sigue en preparación, se imprime un ticket de ANULACIÓN en su área.
 */
async function anularEnTransaccion(
  m: EntityManager,
  pedido: Pedido & { usuario: { nombre: string } },
  lineas: { idDetallePedido: number; cantidad?: number }[],
  motivo: string,
) {
  const ids = lineas.map((l) => l.idDetallePedido);
  const detalles = await m.find(DetallePedido, {
    where: { idDetallePedido: In(ids) },
    relations: { comanda: true, producto: true },
  });
  const anuladosPorComanda = new Map<number, { comanda: Comanda; items: ItemTicket[] }>();

  for (const linea of lineas) {
    const d = detalles.find((x) => x.idDetallePedido === linea.idDetallePedido);
    if (!d || d.comanda.idPedido !== pedido.idPedido)
      throw new HttpError(404, `La línea ${linea.idDetallePedido} no pertenece a este pedido`);
    if (d.estado !== 'Activo') throw new HttpError(409, `La línea de ${d.producto.nombre} ya está anulada`);
    const cantidad = linea.cantidad ?? d.cantidad;
    if (cantidad > d.cantidad)
      throw new HttpError(400, `Solo hay ${d.cantidad} de ${d.producto.nombre} en esa línea`);

    if (cantidad === d.cantidad) {
      await m.update(DetallePedido, d.idDetallePedido, { estado: 'Cancelado' });
    } else {
      // Anulación parcial: la línea activa queda con el resto y se registra otra línea cancelada.
      await m.update(DetallePedido, d.idDetallePedido, { cantidad: d.cantidad - cantidad });
      await m.save(DetallePedido, {
        idComanda: d.idComanda,
        idProducto: d.idProducto,
        cantidad,
        precioUnitarioCobrado: d.precioUnitarioCobrado,
        estado: 'Cancelado',
      });
    }
    const grupo = anuladosPorComanda.get(d.idComanda) ?? { comanda: d.comanda, items: [] };
    grupo.items.push({ cantidad, producto: d.producto.nombre });
    anuladosPorComanda.set(d.idComanda, grupo);
  }

  for (const { comanda, items } of anuladosPorComanda.values()) {
    const activas = await m.countBy(DetallePedido, { idComanda: comanda.idComanda, estado: 'Activo' });
    if (comanda.estadoPreparacion === 'En Preparación') {
      await encolarTicket(m, { tipo: 'Anulación', pedido, comanda, items, motivo });
    }
    if (activas === 0) await m.update(Comanda, comanda.idComanda, { estadoPreparacion: 'Cancelada' });
  }
}

export async function anularLineas(idPedido: number, dto: AnularLineasDto) {
  await AppDataSource.transaction(async (m) => {
    const pedido = await cargarPedido(m, idPedido, true);
    if (pedido.estadoPedido !== 'Abierto') throw new HttpError(409, 'El pedido ya está cerrado');
    await anularEnTransaccion(m, pedido, dto.lineas, dto.motivo);
  });
  return obtenerPedido(idPedido);
}

/**
 * Cancela el pedido completo y libera la mesa.
 * Sin productos enviados: el responsable de la mesa o un rol superior.
 * Con productos enviados: solo Cajero, Jefe de Local o Administrador.
 */
export async function cancelarPedido(idPedido: number, motivo: string, actor: UsuarioSesion) {
  await AppDataSource.transaction(async (m) => {
    const pedido = await cargarPedido(m, idPedido, true);
    if (pedido.estadoPedido !== 'Abierto') throw new HttpError(409, 'El pedido ya está cerrado');

    const activas = await m
      .createQueryBuilder(DetallePedido, 'd')
      .innerJoin('d.comanda', 'c')
      .where('c.idPedido = :idPedido AND d.estado = :e', { idPedido, e: 'Activo' })
      .getMany();

    if (activas.length) {
      if (!tienePermiso(actor.rol, 'pedidos:anular-enviado')) {
        throw new HttpError(
          403,
          'El pedido tiene productos enviados a Cocina/Barra: solo Caja, Jefe de Local o Administrador pueden cancelarlo',
        );
      }
      await anularEnTransaccion(
        m,
        pedido,
        activas.map((d) => ({ idDetallePedido: d.idDetallePedido })),
        motivo,
      );
    } else if (pedido.idUsuario !== actor.idUsuario && !esRolSuperior(actor)) {
      throw new HttpError(403, 'Solo el responsable de la mesa o Caja pueden cancelar este pedido');
    }

    await m.update(Pedido, idPedido, { estadoPedido: 'Cancelado', fechaHoraCierre: new Date() });
    if (pedido.idMesa) await m.update(Mesa, pedido.idMesa, { estado: 'Disponible', idUsuario: null });
  });
  return obtenerPedido(idPedido);
}

// ======================= Comandas (RF-13 adaptado a comandas en papel) =======================

/** Comandas en orden FIFO (las más antiguas primero). */
export async function listarComandas(f: { estado?: EstadoComanda; destino?: Destino }) {
  const qb = AppDataSource.getRepository(Comanda)
    .createQueryBuilder('c')
    .innerJoinAndSelect('c.pedido', 'p')
    .innerJoinAndSelect('p.usuario', 'u')
    .leftJoinAndSelect('c.detalles', 'd')
    .leftJoinAndSelect('d.producto', 'prod')
    .where('p.estadoPedido <> :cancelado', { cancelado: 'Cancelado' })
    .orderBy('c.fechaHoraEnvio', 'ASC')
    .addOrderBy('c.idComanda', 'ASC')
    .addOrderBy('d.idDetallePedido', 'ASC');
  if (f.estado) qb.andWhere('c.estadoPreparacion = :estado', { estado: f.estado });
  // Sin filtro: lo vigente (por entregar, o entregado en pedidos abiertos), nunca todo el historial.
  else
    qb.andWhere(
      "(c.estadoPreparacion = 'En Preparación' OR (c.estadoPreparacion = 'Entregado' AND p.estadoPedido = 'Abierto'))",
    );
  if (f.destino) qb.andWhere('c.destino = :destino', { destino: f.destino });
  if (f.estado === 'Entregado') qb.andWhere('p.estadoPedido = :abierto', { abierto: 'Abierto' });

  return (await qb.getMany()).map((c) => ({
    idComanda: c.idComanda,
    destino: c.destino,
    estadoPreparacion: c.estadoPreparacion,
    fechaHoraEnvio: c.fechaHoraEnvio,
    observacion: c.observacion,
    pedido: {
      idPedido: c.pedido.idPedido,
      numeroPedido: c.pedido.numeroPedido,
      tipoPedido: c.pedido.tipoPedido,
      idMesa: c.pedido.idMesa,
      responsable: c.pedido.usuario.nombre,
      vinculadoCaja: c.pedido.vinculadoCaja,
    },
    detalles: c.detalles.map((d) => ({
      producto: d.producto.nombre,
      cantidad: d.cantidad,
      estado: d.estado,
    })),
  }));
}

/** La sala marca la comanda como entregada al llevarla a la mesa. */
export async function entregarComanda(idComanda: number) {
  return AppDataSource.transaction(async (m) => {
    const c = await m.findOne(Comanda, { where: { idComanda }, lock: { mode: 'pessimistic_write' } });
    if (!c) throw new HttpError(404, 'Comanda no encontrada');
    if (c.estadoPreparacion !== 'En Preparación')
      throw new HttpError(409, `La comanda ya está ${c.estadoPreparacion.toLowerCase()}`);
    await m.update(Comanda, idComanda, { estadoPreparacion: 'Entregado' });
    return { idComanda, estadoPreparacion: 'Entregado' as const };
  });
}

/** Vuelve a imprimir una comanda (sale marcada REIMPRESIÓN para no prepararla dos veces). */
export async function reimprimirComanda(idComanda: number) {
  return AppDataSource.transaction(async (m) => {
    const c = await m.findOne(Comanda, { where: { idComanda }, relations: { detalles: { producto: true } } });
    if (!c) throw new HttpError(404, 'Comanda no encontrada');
    if (c.estadoPreparacion === 'Cancelada') throw new HttpError(409, 'La comanda está cancelada');
    const pedido = await cargarPedido(m, c.idPedido);
    const items = c.detalles
      .filter((d) => d.estado === 'Activo')
      .map((d) => ({ cantidad: d.cantidad, producto: d.producto.nombre }));
    const trabajo = await encolarTicket(m, { tipo: 'Comanda', pedido, comanda: c, items, reimpresion: true });
    return { idTrabajo: trabajo.idTrabajo };
  });
}
