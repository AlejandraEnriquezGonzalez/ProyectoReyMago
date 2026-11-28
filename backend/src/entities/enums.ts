/** Valores permitidos para las columnas de estado/tipo (ver docs/decisiones-modelo.md). */

export const ROLES = ['Administrador', 'Jefe de Local', 'Cajero', 'Garzón', 'Cocina', 'Barra'] as const;
export type NombreRol = (typeof ROLES)[number];

export const ESTADOS_MESA = ['Disponible', 'Ocupada'] as const;
export type EstadoMesa = (typeof ESTADOS_MESA)[number];

export const TIPOS_PEDIDO = ['Mesa', 'Para Llevar'] as const;
export type TipoPedido = (typeof TIPOS_PEDIDO)[number];

export const ESTADOS_PEDIDO = ['Abierto', 'Pagado', 'Cancelado'] as const;
export type EstadoPedido = (typeof ESTADOS_PEDIDO)[number];

export const DESTINOS = ['Cocina', 'Barra'] as const;
export type Destino = (typeof DESTINOS)[number];

export const ESTADOS_COMANDA = ['En Preparación', 'Entregado', 'Cancelada'] as const;
export type EstadoComanda = (typeof ESTADOS_COMANDA)[number];

export const ESTADOS_DETALLE = ['Activo', 'Cancelado'] as const;
export type EstadoDetalle = (typeof ESTADOS_DETALLE)[number];

export const METODOS_PAGO = ['Efectivo', 'Débito', 'Crédito'] as const;
export type MetodoPago = (typeof METODOS_PAGO)[number];

export const TURNOS = ['Mañana', 'Tarde', 'Noche'] as const;
export type Turno = (typeof TURNOS)[number];

export const ESTADOS_CAJA = ['Abierta', 'Cerrada'] as const;
export type EstadoCaja = (typeof ESTADOS_CAJA)[number];

export const TIPOS_MOVIMIENTO_CAJA = ['Deposito', 'Pago Proveedor'] as const;
export type TipoMovimientoCaja = (typeof TIPOS_MOVIMIENTO_CAJA)[number];

export const TIPOS_MOVIMIENTO_INVENTARIO = ['Ingreso', 'Venta', 'Merma', 'Ajuste'] as const;
export type TipoMovimientoInventario = (typeof TIPOS_MOVIMIENTO_INVENTARIO)[number];

export const MOTIVOS_MERMA = [
  'Llegó en mal estado',
  'Se rompió',
  'Venció',
  'Error de preparación',
  'Otro',
] as const;
export type MotivoMerma = (typeof MOTIVOS_MERMA)[number];

export const ESTADOS_CONTEO = ['Pendiente', 'Ajustado', 'Descartado', 'Sin Diferencia'] as const;
export type EstadoConteo = (typeof ESTADOS_CONTEO)[number];

export const TIPOS_IMPRESION = ['Comanda', 'Anulación', 'Comprobante'] as const;
export type TipoImpresion = (typeof TIPOS_IMPRESION)[number];

export const ESTADOS_IMPRESION = ['Pendiente', 'Impreso', 'Error'] as const;
export type EstadoImpresion = (typeof ESTADOS_IMPRESION)[number];

/** Construye la condición SQL `columna IN ('a','b')` para un @Check. */
export function enLista(columna: string, valores: readonly string[]): string {
  return `\`${columna}\` IN (${valores.map((v) => `'${v.replace(/'/g, "''")}'`).join(', ')})`;
}
