import type { EntityManager } from 'typeorm';
import {
  TrabajoImpresion,
  type Comanda,
  type Destino,
  type Pedido,
  type TipoImpresion,
} from '../../entities';

export interface ItemTicket {
  cantidad: number;
  producto: string;
}

export interface ContenidoTicket extends Record<string, unknown> {
  tipo: TipoImpresion;
  destino: Destino;
  reimpresion: boolean;
  numeroPedido: number;
  tipoPedido: string;
  mesa: number | null;
  responsable: string;
  vinculadoCaja: boolean;
  fechaHora: string;
  items: ItemTicket[];
  observacion: string | null;
  motivo: string | null;
}

/**
 * Encola un ticket para el agente de impresión local. El contenido se guarda ya armado
 * (foto del momento) para que reimprimir o imprimir tarde no cambie lo que salió en papel.
 */
export async function encolarTicket(
  m: EntityManager,
  datos: {
    tipo: TipoImpresion;
    pedido: Pedido & { usuario: { nombre: string } };
    comanda: Comanda;
    items: ItemTicket[];
    motivo?: string | null;
    reimpresion?: boolean;
  },
): Promise<TrabajoImpresion> {
  const ahora = new Date();
  const contenido: ContenidoTicket = {
    tipo: datos.tipo,
    destino: datos.comanda.destino,
    reimpresion: datos.reimpresion ?? false,
    numeroPedido: datos.pedido.numeroPedido,
    tipoPedido: datos.pedido.tipoPedido,
    mesa: datos.pedido.idMesa,
    responsable: datos.pedido.usuario.nombre,
    vinculadoCaja: datos.pedido.vinculadoCaja,
    fechaHora: ahora.toISOString(),
    items: datos.items,
    observacion: datos.comanda.observacion,
    motivo: datos.motivo ?? null,
  };
  return m.save(TrabajoImpresion, {
    idComanda: datos.comanda.idComanda,
    tipo: datos.tipo,
    destino: datos.comanda.destino,
    contenido,
    fechaCreacion: ahora,
  });
}

export interface ContenidoComprobante extends Record<string, unknown> {
  tipo: 'Comprobante';
  destino: Destino;
  reimpresion: boolean;
  idVenta: number;
  numeroPedido: number;
  tipoPedido: string;
  mesa: number | null;
  responsable: string;
  vinculadoCaja: boolean;
  fechaHora: string;
  items: { cantidad: number; producto: string; precioUnitario: number; subtotal: number }[];
  neto: number;
  iva: number;
  total: number;
  propina: number;
  totalPagado: number;
  pagos: { metodoPago: string; monto: number }[];
}

/** Impresora del comprobante interno: Caja comparte la impresora de Barra (mismo mesón). */
export const DESTINO_COMPROBANTE: Destino = 'Barra';

export async function encolarComprobante(m: EntityManager, idVenta: number, contenido: ContenidoComprobante) {
  return m.save(TrabajoImpresion, {
    idVenta,
    idComanda: null,
    tipo: 'Comprobante',
    destino: contenido.destino,
    contenido,
    fechaCreacion: new Date(),
  });
}
