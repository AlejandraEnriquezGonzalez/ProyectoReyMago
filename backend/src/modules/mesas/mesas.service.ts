import { AppDataSource } from '../../config/data-source';
import { Mesa, Pedido } from '../../entities';
import { esDuplicado } from '../../utils/db-errors';
import { HttpError } from '../../utils/http-error';

const mesas = () => AppDataSource.getRepository(Mesa);

/** RF-02: mapa de mesas con su estado, responsable y resumen del pedido abierto. */
export async function listarMesas() {
  const lista = await mesas().find({ relations: { usuario: true }, order: { idMesa: 'ASC' } });
  const abiertos = await AppDataSource.query(
    `SELECT p.id_pedido, p.id_mesa, p.numero_pedido, p.cantidad_comensales, p.fecha_hora_apertura, p.vinculado_caja,
            COALESCE((SELECT SUM(d.cantidad * d.precio_unitario_cobrado)
                        FROM detalle_pedido d JOIN comanda c ON c.id_comanda = d.id_comanda
                       WHERE c.id_pedido = p.id_pedido AND d.estado = 'Activo'), 0) AS total,
            (SELECT COUNT(*) FROM comanda c
              WHERE c.id_pedido = p.id_pedido AND c.estado_preparacion = 'En Preparación') AS pendientes
       FROM pedido p
      WHERE p.estado_pedido = 'Abierto' AND p.tipo_pedido = 'Mesa'`,
  );
  const porMesa = new Map<number, Record<string, unknown>>(
    abiertos.map((p: Record<string, unknown>) => [Number(p.id_mesa), p]),
  );

  return lista.map((m) => {
    const p = porMesa.get(m.idMesa);
    return {
      idMesa: m.idMesa,
      ubicacion: m.ubicacion,
      capacidadPersonas: m.capacidadPersonas,
      estado: m.estado,
      responsable: m.usuario ? { idUsuario: m.usuario.idUsuario, nombre: m.usuario.nombre } : null,
      pedido: p
        ? {
            idPedido: Number(p.id_pedido),
            numeroPedido: Number(p.numero_pedido),
            cantidadComensales: p.cantidad_comensales === null ? null : Number(p.cantidad_comensales),
            fechaHoraApertura: p.fecha_hora_apertura,
            vinculadoCaja: Boolean(Number(p.vinculado_caja)),
            total: Number(p.total),
            comandasPendientes: Number(p.pendientes),
          }
        : null,
    };
  });
}

export async function crearMesa(datos: { idMesa: number; ubicacion: string; capacidadPersonas: number }) {
  if (await mesas().findOneBy({ idMesa: datos.idMesa }))
    throw new HttpError(409, `Ya existe la mesa ${datos.idMesa}`);
  return mesas()
    .save(mesas().create({ ...datos, estado: 'Disponible' }))
    .catch((err) => {
      if (esDuplicado(err)) throw new HttpError(409, `Ya existe la mesa ${datos.idMesa}`);
      throw err;
    });
}

export async function actualizarMesa(
  idMesa: number,
  datos: { ubicacion?: string; capacidadPersonas?: number },
) {
  if (!(await mesas().findOneBy({ idMesa }))) throw new HttpError(404, 'Mesa no encontrada');
  await mesas().update(idMesa, datos);
  return mesas().findOneByOrFail({ idMesa });
}

/** Solo se elimina una mesa libre que nunca tuvo pedidos (las demás conservan su historial). */
export async function eliminarMesa(idMesa: number) {
  const mesa = await mesas().findOneBy({ idMesa });
  if (!mesa) throw new HttpError(404, 'Mesa no encontrada');
  if (await AppDataSource.getRepository(Pedido).countBy({ idMesa })) {
    throw new HttpError(409, 'No se puede eliminar: la mesa tiene pedidos registrados');
  }
  await mesas().delete(idMesa);
}
