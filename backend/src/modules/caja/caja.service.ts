import type { EntityManager } from 'typeorm';
import { AppDataSource } from '../../config/data-source';
import { Caja, MovimientoCaja, type TipoMovimientoCaja, type Turno } from '../../entities';
import type { UsuarioSesion } from '../../types/express';
import { esDuplicado } from '../../utils/db-errors';
import { HttpError } from '../../utils/http-error';

/** Turno sugerido según la hora local: Mañana antes de las 14:00, Tarde hasta las 18:59, Noche desde las 19:00. */
export function turnoSugerido(fecha = new Date()): Turno {
  const h = fecha.getHours();
  return h < 14 ? 'Mañana' : h < 19 ? 'Tarde' : 'Noche';
}

const cajas = () => AppDataSource.getRepository(Caja);

export async function cajaAbierta(m: EntityManager = AppDataSource.manager) {
  return m.findOne(Caja, { where: { estado: 'Abierta' }, relations: { usuario: true } });
}

/** Estado público de la caja (sin montos): lo usan Garzón y Cajero para saber si se puede cobrar. */
export async function estadoCaja() {
  const c = await cajaAbierta();
  return {
    abierta: !!c,
    caja: c ? { idCaja: c.idCaja, turno: c.turno, cajero: c.usuario.nombre, fechaHora: c.fechaHora } : null,
    turnoSugerido: turnoSugerido(),
  };
}

/**
 * Totales del turno. Arqueo (decisión del usuario: un depósito es un retiro para llevar al banco):
 *   efectivo esperado = saldo inicial + pagos en efectivo − depósitos − pagos a proveedor
 *   diferencia        = efectivo contado − efectivo esperado (negativo = faltante)
 */
async function totales(m: EntityManager, c: Caja) {
  const pagos: { metodo: string; total: string }[] = await m.query(
    'SELECT metodo_pago AS metodo, COALESCE(SUM(monto), 0) AS total FROM pago WHERE id_caja = ? GROUP BY metodo_pago',
    [c.idCaja],
  );
  const [ventas] = await m.query(
    `SELECT COUNT(DISTINCT v.id_venta) AS cantidad, COALESCE(SUM(v.propina), 0) AS propinas
       FROM venta v WHERE v.id_venta IN (SELECT DISTINCT p.id_venta FROM pago p WHERE p.id_caja = ?)`,
    [c.idCaja],
  );
  const movs: { tipo: TipoMovimientoCaja; total: string }[] = await m.query(
    'SELECT tipo, COALESCE(SUM(monto), 0) AS total FROM movimiento_caja WHERE id_caja = ? GROUP BY tipo',
    [c.idCaja],
  );
  const pago = (metodo: string) => Number(pagos.find((p) => p.metodo === metodo)?.total ?? 0);
  const mov = (tipo: TipoMovimientoCaja) => Number(movs.find((x) => x.tipo === tipo)?.total ?? 0);

  const efectivo = pago('Efectivo');
  const debito = pago('Débito');
  const credito = pago('Crédito');
  const depositos = mov('Deposito');
  const pagosProveedor = mov('Pago Proveedor');
  const efectivoEsperado = c.saldoInicial + efectivo - depositos - pagosProveedor;
  return {
    cantidadVentas: Number(ventas.cantidad),
    ventasEfectivo: efectivo,
    ventasDebito: debito,
    ventasCredito: credito,
    totalCobrado: efectivo + debito + credito,
    propinas: Number(ventas.propinas),
    depositos,
    pagosProveedor,
    efectivoEsperado,
    diferencia: c.saldoContado === null ? null : c.saldoContado - efectivoEsperado,
  };
}

async function buscar(m: EntityManager, idCaja: number, bloquear = false) {
  if (bloquear) await m.findOne(Caja, { where: { idCaja }, lock: { mode: 'pessimistic_write' } });
  const c = await m.findOne(Caja, { where: { idCaja }, relations: { usuario: true } });
  if (!c) throw new HttpError(404, 'Turno de caja no encontrado');
  return c;
}

export async function resumen(idCaja: number, m: EntityManager = AppDataSource.manager) {
  const c = await buscar(m, idCaja);
  const movimientos = await m.find(MovimientoCaja, {
    where: { idCaja },
    order: { fechaHora: 'ASC', idMovimiento: 'ASC' },
  });
  return {
    idCaja: c.idCaja,
    turno: c.turno,
    estado: c.estado,
    cajero: { idUsuario: c.usuario.idUsuario, nombre: c.usuario.nombre },
    saldoInicial: c.saldoInicial,
    saldoContado: c.saldoContado,
    fechaHora: c.fechaHora,
    fechaHoraCierre: c.fechaHoraCierre,
    movimientos: movimientos.map((x) => ({
      idMovimiento: x.idMovimiento,
      tipo: x.tipo,
      monto: x.monto,
      motivo: x.motivo,
      fechaHora: x.fechaHora,
    })),
    totales: await totales(m, c),
  };
}

export async function resumenActual() {
  const c = await cajaAbierta();
  return c ? resumen(c.idCaja) : null;
}

/** Abre un turno de caja. Solo puede haber una caja abierta (lo garantiza también un índice único). */
export async function abrir(datos: { turno: Turno; saldoInicial: number }, actor: UsuarioSesion) {
  const abierta = await cajaAbierta();
  if (abierta)
    throw new HttpError(
      409,
      `Ya hay una caja abierta (turno ${abierta.turno}, ${abierta.usuario.nombre}). Ciérrala antes de abrir otra`,
    );
  try {
    const c = await cajas().save({
      idUsuario: actor.idUsuario,
      turno: datos.turno,
      estado: 'Abierta',
      saldoInicial: datos.saldoInicial,
      fechaHora: new Date(),
    });
    return resumen(c.idCaja);
  } catch (err) {
    if (esDuplicado(err)) throw new HttpError(409, 'Ya hay una caja abierta');
    throw err;
  }
}

/** Depósito al banco o pago a proveedor en efectivo: no puede superar el efectivo disponible. */
export async function registrarMovimiento(
  idCaja: number,
  datos: { tipo: TipoMovimientoCaja; monto: number; motivo?: string | null },
) {
  await AppDataSource.transaction(async (m) => {
    const c = await buscar(m, idCaja, true);
    if (c.estado !== 'Abierta') throw new HttpError(409, 'La caja está cerrada');
    const { efectivoEsperado } = await totales(m, c);
    if (datos.monto > efectivoEsperado) {
      throw new HttpError(
        409,
        `No hay suficiente efectivo en caja: disponible $${efectivoEsperado.toLocaleString('es-CL')}`,
        {
          monto: [`Máximo $${efectivoEsperado.toLocaleString('es-CL')}`],
        },
      );
    }
    await m.save(MovimientoCaja, {
      idCaja,
      tipo: datos.tipo,
      monto: datos.monto,
      motivo: datos.motivo ?? null,
      fechaHora: new Date(),
    });
  });
  return resumen(idCaja);
}

/** Cierre con arqueo. Lo puede hacer cualquier Cajero o el Administrador (cambio de turno). */
export async function cerrar(idCaja: number, saldoContado: number) {
  await AppDataSource.transaction(async (m) => {
    const c = await buscar(m, idCaja, true);
    if (c.estado !== 'Abierta') throw new HttpError(409, 'La caja ya está cerrada');
    await m.update(Caja, idCaja, { estado: 'Cerrada', saldoContado, fechaHoraCierre: new Date() });
  });
  return resumen(idCaja);
}

/** Historial de turnos (más recientes primero) con su arqueo. */
export async function historial(limite = 30) {
  const lista = await cajas().find({
    relations: { usuario: true },
    order: { fechaHora: 'DESC', idCaja: 'DESC' },
    take: limite,
  });
  return Promise.all(
    lista.map(async (c) => {
      const t = await totales(AppDataSource.manager, c);
      return {
        idCaja: c.idCaja,
        turno: c.turno,
        estado: c.estado,
        cajero: c.usuario.nombre,
        fechaHora: c.fechaHora,
        fechaHoraCierre: c.fechaHoraCierre,
        saldoInicial: c.saldoInicial,
        saldoContado: c.saldoContado,
        totalCobrado: t.totalCobrado,
        efectivoEsperado: t.efectivoEsperado,
        diferencia: t.diferencia,
      };
    }),
  );
}
