import { AppDataSource } from '../../config/data-source';
import { TrabajoImpresion, type Destino } from '../../entities';
import { HttpError } from '../../utils/http-error';

/** Después de este número de fallos el trabajo deja de reintentarse solo y queda para revisión. */
export const MAX_INTENTOS = 5;
/** Un ticket pendiente por más de este tiempo indica que el agente o la impresora tienen problemas. */
export const SEGUNDOS_ATRASO = 60;

const repo = () => AppDataSource.getRepository(TrabajoImpresion);

/**
 * Trabajos que el agente debe imprimir, en orden FIFO: pendientes y con error que aún
 * no superan el máximo de intentos.
 */
export async function pendientes(destino: Destino | undefined, limite: number) {
  const qb = repo()
    .createQueryBuilder('t')
    .where('(t.estado = :pend OR (t.estado = :err AND t.intentos < :max))', {
      pend: 'Pendiente',
      err: 'Error',
      max: MAX_INTENTOS,
    })
    .orderBy('t.fechaCreacion', 'ASC')
    .addOrderBy('t.idTrabajo', 'ASC')
    .take(limite);
  if (destino) qb.andWhere('t.destino = :destino', { destino });
  return (await qb.getMany()).map((t) => ({
    idTrabajo: t.idTrabajo,
    tipo: t.tipo,
    destino: t.destino,
    intentos: t.intentos,
    contenido: t.contenido,
  }));
}

async function buscar(idTrabajo: number) {
  const t = await repo().findOneBy({ idTrabajo });
  if (!t) throw new HttpError(404, 'Trabajo de impresión no encontrado');
  return t;
}

export async function marcarImpreso(idTrabajo: number) {
  const t = await buscar(idTrabajo);
  if (t.estado !== 'Impreso')
    await repo().update(idTrabajo, { estado: 'Impreso', fechaImpresion: new Date(), ultimoError: null });
  return { idTrabajo, estado: 'Impreso' as const };
}

export async function marcarError(idTrabajo: number, mensaje: string) {
  const t = await buscar(idTrabajo);
  if (t.estado === 'Impreso') return { idTrabajo, estado: t.estado, intentos: t.intentos };
  await repo().update(idTrabajo, {
    estado: 'Error',
    intentos: t.intentos + 1,
    ultimoError: mensaje.slice(0, 255),
  });
  return { idTrabajo, estado: 'Error' as const, intentos: t.intentos + 1 };
}

/** Vuelve a poner en cola un trabajo con error (por ejemplo, después de reparar la impresora). */
export async function reintentar(idTrabajo: number) {
  const t = await buscar(idTrabajo);
  if (t.estado !== 'Error') throw new HttpError(409, 'Solo se pueden reintentar trabajos con error');
  await repo().update(idTrabajo, { estado: 'Pendiente', intentos: 0, ultimoError: null });
  return { idTrabajo, estado: 'Pendiente' as const };
}

/** Problemas de impresión visibles para la sala: tickets atrasados o con error. */
export async function estado() {
  const limite = new Date(Date.now() - SEGUNDOS_ATRASO * 1000);
  const problemas = await repo()
    .createQueryBuilder('t')
    .leftJoinAndSelect('t.comanda', 'c')
    .leftJoinAndSelect('t.venta', 'v')
    .leftJoinAndSelect('v.pedido', 'pv')
    .leftJoinAndSelect('c.pedido', 'p')
    .where('(t.estado = :err OR (t.estado = :pend AND t.fechaCreacion < :limite))', {
      err: 'Error',
      pend: 'Pendiente',
      limite,
    })
    // TypeORM no agrega paréntesis entre where/andWhere: cada condición con OR va entre paréntesis.
    .andWhere("(t.tipo <> 'Comanda' OR p.estadoPedido <> 'Cancelado')")
    .orderBy('t.fechaCreacion', 'ASC')
    .getMany();
  return {
    atrasados: problemas.filter((t) => t.estado === 'Pendiente').length,
    conError: problemas.filter((t) => t.estado === 'Error').length,
    trabajos: problemas.map((t) => ({
      idTrabajo: t.idTrabajo,
      tipo: t.tipo,
      destino: t.destino,
      estado: t.estado,
      intentos: t.intentos,
      ultimoError: t.ultimoError,
      fechaCreacion: t.fechaCreacion,
      numeroPedido: (t.comanda?.pedido ?? t.venta?.pedido)?.numeroPedido ?? null,
      idMesa: (t.comanda?.pedido ?? t.venta?.pedido)?.idMesa ?? null,
    })),
  };
}
