import type { EntityManager } from 'typeorm';
import { AppDataSource } from '../../config/data-source';
import { Caja, Comanda, DetallePedido, Mesa, Pago, Pedido, Venta } from '../../entities';
import type { UsuarioSesion } from '../../types/express';
import { esDuplicado } from '../../utils/db-errors';
import { HttpError } from '../../utils/http-error';
import { ivaDesde } from '../../utils/money';
import { cajaAbierta } from '../caja/caja.service';
import { DESTINO_COMPROBANTE, encolarComprobante, type ContenidoComprobante } from '../impresion/tickets';
import { descontarFefo, type Faltante } from '../inventario/fefo';
import { bloquearProductos } from '../inventario/stock';
import {
  cargarPedido,
  conReintentoNumero,
  generarComanda,
  siguienteNumeroPedido,
} from '../pedidos/pedidos.service';
import type { CobroDto, ParaLlevarDto } from './ventas.schemas';

const fmt = (n: number) => `$${n.toLocaleString('es-CL')}`;

// ======================= Comprobante (RF-07) =======================

/** Comprobante interno de la venta (no tributario). Se arma siempre desde lo registrado. */
export async function comprobante(idVenta: number, m: EntityManager = AppDataSource.manager) {
  const venta = await m.findOne(Venta, { where: { idVenta }, relations: { pagos: true } });
  if (!venta) throw new HttpError(404, 'Venta no encontrada');
  const pedido = await m.findOneOrFail(Pedido, {
    where: { idPedido: venta.idPedido },
    relations: { usuario: true },
  });
  const lineas = await m
    .createQueryBuilder(DetallePedido, 'd')
    .innerJoin('d.comanda', 'c')
    .innerJoinAndSelect('d.producto', 'p')
    .where('c.idPedido = :id AND d.estado = :e', { id: pedido.idPedido, e: 'Activo' })
    .orderBy('d.idDetallePedido', 'ASC')
    .getMany();

  // Agrupa por producto y precio (un mismo producto pedido en varias tandas sale en una línea).
  const items = new Map<
    string,
    { cantidad: number; producto: string; precioUnitario: number; subtotal: number }
  >();
  for (const d of lineas) {
    const clave = `${d.idProducto}-${d.precioUnitarioCobrado}`;
    const it = items.get(clave) ?? {
      cantidad: 0,
      producto: d.producto.nombre,
      precioUnitario: d.precioUnitarioCobrado,
      subtotal: 0,
    };
    it.cantidad += d.cantidad;
    it.subtotal += d.cantidad * d.precioUnitarioCobrado;
    items.set(clave, it);
  }

  return {
    idVenta: venta.idVenta,
    idPedido: pedido.idPedido,
    numeroPedido: pedido.numeroPedido,
    tipoPedido: pedido.tipoPedido,
    mesa: pedido.idMesa,
    responsable: pedido.usuario.nombre,
    vinculadoCaja: pedido.vinculadoCaja,
    fechaHoraPago: venta.fechaHoraPago,
    items: [...items.values()],
    neto: venta.subtotalNeto,
    iva: venta.montoIva,
    total: venta.subtotalNeto + venta.montoIva,
    propina: venta.propina,
    totalPagado: venta.totalPagado,
    pagos: venta.pagos
      .sort((a, b) => a.idPago - b.idPago)
      .map((p) => ({ metodoPago: p.metodoPago, monto: p.monto })),
  };
}
export type Comprobante = Awaited<ReturnType<typeof comprobante>>;

function contenidoTicket(c: Comprobante, reimpresion: boolean): ContenidoComprobante {
  return {
    tipo: 'Comprobante',
    destino: DESTINO_COMPROBANTE,
    reimpresion,
    idVenta: c.idVenta,
    numeroPedido: c.numeroPedido,
    tipoPedido: c.tipoPedido,
    mesa: c.mesa,
    responsable: c.responsable,
    vinculadoCaja: c.vinculadoCaja,
    fechaHora: new Date(c.fechaHoraPago).toISOString(),
    items: c.items,
    neto: c.neto,
    iva: c.iva,
    total: c.total,
    propina: c.propina,
    totalPagado: c.totalPagado,
    pagos: c.pagos,
  };
}

/** Reimprime el MISMO comprobante (copia): no crea otra venta (RNF-03). */
export async function reimprimirComprobante(idVenta: number) {
  return AppDataSource.transaction(async (m) => {
    const c = await comprobante(idVenta, m);
    const t = await encolarComprobante(m, idVenta, contenidoTicket(c, true));
    return { idTrabajo: t.idTrabajo };
  });
}

export async function ventaDePedido(idPedido: number) {
  const venta = await AppDataSource.getRepository(Venta).findOneBy({ idPedido });
  if (!venta) throw new HttpError(404, 'El pedido no tiene una venta registrada');
  return comprobante(venta.idVenta);
}

/** Ventas cobradas en un turno de caja (más recientes primero). */
export async function ventasDeCaja(idCaja: number) {
  const filas: Record<string, unknown>[] = await AppDataSource.query(
    `SELECT v.id_venta, v.total_pagado, v.propina, v.fecha_hora_pago, p.numero_pedido, p.tipo_pedido, p.id_mesa,
            GROUP_CONCAT(DISTINCT pg.metodo_pago ORDER BY pg.metodo_pago SEPARATOR ', ') AS metodos
       FROM venta v
       JOIN pedido p ON p.id_pedido = v.id_pedido
       JOIN pago pg ON pg.id_venta = v.id_venta
      WHERE pg.id_caja = ?
      GROUP BY v.id_venta
      ORDER BY v.fecha_hora_pago DESC, v.id_venta DESC`,
    [idCaja],
  );
  return filas.map((f) => ({
    idVenta: Number(f.id_venta),
    numeroPedido: Number(f.numero_pedido),
    tipoPedido: f.tipo_pedido,
    idMesa: f.id_mesa === null ? null : Number(f.id_mesa),
    totalPagado: Number(f.total_pagado),
    propina: Number(f.propina),
    metodos: f.metodos,
    fechaHoraPago: f.fecha_hora_pago,
  }));
}

// ======================= Cobro (RF-06, RF-07, RF-10, RNF-03) =======================

/**
 * Registra la venta de un pedido dentro de una transacción ya abierta:
 * venta + pagos en la caja abierta + descuento FEFO de inventario + comprobante para imprimir.
 */
async function registrarVenta(
  m: EntityManager,
  pedido: Pedido & { usuario: { nombre: string } },
  dto: CobroDto,
  actor: UsuarioSesion,
) {
  const abierta = await cajaAbierta(m);
  // Bloquea el turno: un cierre simultáneo espera a que termine este cobro (y viceversa).
  const caja =
    abierta &&
    (await m.findOne(Caja, { where: { idCaja: abierta.idCaja }, lock: { mode: 'pessimistic_write' } }));
  if (!caja || caja.estado !== 'Abierta')
    throw new HttpError(409, 'No hay caja abierta. Abre la caja antes de cobrar');
  if (await m.findOneBy(Venta, { idPedido: pedido.idPedido })) {
    throw new HttpError(409, 'Este pedido ya fue cobrado'); // RNF-03: una sola venta por pedido
  }

  const lineas = await m
    .createQueryBuilder(DetallePedido, 'd')
    .innerJoin('d.comanda', 'c')
    .innerJoinAndSelect('d.producto', 'p')
    .where('c.idPedido = :id AND d.estado = :e', { id: pedido.idPedido, e: 'Activo' })
    .orderBy('d.idDetallePedido', 'ASC')
    .getMany();
  const bruto = lineas.reduce((s, d) => s + d.cantidad * d.precioUnitarioCobrado, 0);
  if (bruto === 0)
    throw new HttpError(409, 'El pedido no tiene productos por cobrar. Si los clientes se fueron, cancélalo');

  if (dto.propina > bruto)
    throw new HttpError(400, 'La propina no puede superar el consumo', {
      propina: ['La propina no puede superar el consumo'],
    });
  const totalPagado = bruto + dto.propina;
  const sumaPagos = dto.pagos.reduce((s, p) => s + p.monto, 0);
  if (sumaPagos !== totalPagado) {
    throw new HttpError(400, `Los pagos suman ${fmt(sumaPagos)} y el total a pagar es ${fmt(totalPagado)}`, {
      pagos: [`Deben sumar exactamente ${fmt(totalPagado)}`],
    });
  }

  const { neto, iva } = ivaDesde(bruto);
  const ahora = new Date();
  let venta: Venta;
  try {
    venta = await m.save(Venta, {
      idPedido: pedido.idPedido,
      subtotalNeto: neto,
      montoIva: iva,
      propina: dto.propina,
      totalPagado,
      fechaHoraPago: ahora,
    });
  } catch (err) {
    if (esDuplicado(err)) throw new HttpError(409, 'Este pedido ya fue cobrado');
    throw err;
  }
  for (const p of dto.pagos)
    await m.insert(Pago, {
      idVenta: venta.idVenta,
      idCaja: caja.idCaja,
      metodoPago: p.metodoPago,
      monto: p.monto,
    });

  // RF-10: rebaja de stock por FEFO al confirmar el pago (productos que controlan inventario).
  const inventariables = lineas.filter((d) => d.producto.controlaInventario);
  await bloquearProductos(m, [...new Set(inventariables.map((d) => d.idProducto))]);
  const faltantes: Faltante[] = [];
  for (const d of inventariables) {
    const falta = await descontarFefo(m, d, actor.idUsuario, ahora);
    if (falta > 0)
      faltantes.push({
        idDetallePedido: d.idDetallePedido,
        idProducto: d.idProducto,
        producto: d.producto.nombre,
        cantidad: falta,
      });
  }

  await m.update(Pedido, pedido.idPedido, { estadoPedido: 'Pagado', fechaHoraCierre: ahora });
  if (pedido.idMesa) await m.update(Mesa, pedido.idMesa, { estado: 'Disponible', idUsuario: null });

  const comp = await comprobante(venta.idVenta, m);
  await encolarComprobante(m, venta.idVenta, contenidoTicket(comp, false));
  return { comprobante: comp, faltantes };
}

/** Cobra una mesa: Cajero o Administrador cualquiera; el Garzón solo las mesas que él abrió. */
export async function cobrarPedido(idPedido: number, dto: CobroDto, actor: UsuarioSesion) {
  return AppDataSource.transaction(async (m) => {
    const pedido = await cargarPedido(m, idPedido, true);
    if (pedido.estadoPedido !== 'Abierto')
      throw new HttpError(409, `El pedido está ${pedido.estadoPedido.toLowerCase()}`);
    if (!(await cajaAbierta(m)))
      throw new HttpError(409, 'No hay caja abierta. Abre la caja antes de cobrar');
    if (actor.rol === 'Garzón' && pedido.idUsuario !== actor.idUsuario) {
      throw new HttpError(
        403,
        `Solo ${pedido.vinculadoCaja ? 'Caja' : pedido.usuario.nombre} puede cobrar esta mesa`,
      );
    }
    const pendientes = await m.countBy(Comanda, { idPedido, estadoPreparacion: 'En Preparación' });
    if (pendientes) {
      throw new HttpError(
        409,
        `Hay ${pendientes} comanda(s) sin marcar como entregadas. Márcalas o anúlalas antes de cobrar`,
      );
    }
    return registrarVenta(m, pedido, dto, actor);
  });
}

/**
 * Pedido para llevar (se paga al emitir): en una sola transacción crea el pedido, genera las comandas
 * (que se imprimen en Cocina/Barra) y registra la venta. Si algo falla, no queda nada registrado.
 */
export async function pedidoParaLlevar(dto: ParaLlevarDto, actor: UsuarioSesion) {
  return conReintentoNumero(() =>
    AppDataSource.transaction(async (m) => {
      if (!(await cajaAbierta(m)))
        throw new HttpError(409, 'No hay caja abierta. Abre la caja antes de cobrar');
      const nuevo = await m.save(Pedido, {
        numeroPedido: await siguienteNumeroPedido(m),
        tipoPedido: 'Para Llevar',
        idMesa: null,
        idUsuario: actor.idUsuario,
        vinculadoCaja: true,
        cantidadComensales: null,
        estadoPedido: 'Abierto',
        fechaHoraApertura: new Date(),
      });
      const pedido = await cargarPedido(m, nuevo.idPedido);
      await generarComanda(m, pedido, { items: dto.items, observacion: dto.observacion });
      return registrarVenta(m, pedido, { propina: dto.propina, pagos: dto.pagos }, actor);
    }),
  );
}
