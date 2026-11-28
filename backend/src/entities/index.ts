import { Caja } from './Caja';
import { Categoria } from './Categoria';
import { Comanda } from './Comanda';
import { Configuracion } from './Configuracion';
import { ConteoFisico } from './ConteoFisico';
import { DetallePedido } from './DetallePedido';
import { InventarioLote } from './InventarioLote';
import { Mesa } from './Mesa';
import { MovimientoCaja } from './MovimientoCaja';
import { MovimientoInventario } from './MovimientoInventario';
import { Pago } from './Pago';
import { Pedido } from './Pedido';
import { ProductoMenu } from './ProductoMenu';
import { Proveedor } from './Proveedor';
import { Rol } from './Rol';
import { TrabajoImpresion } from './TrabajoImpresion';
import { Usuario } from './Usuario';
import { Venta } from './Venta';

export * from './enums';
export {
  Caja,
  Categoria,
  Comanda,
  Configuracion,
  ConteoFisico,
  DetallePedido,
  InventarioLote,
  Mesa,
  MovimientoCaja,
  MovimientoInventario,
  Pago,
  Pedido,
  ProductoMenu,
  Proveedor,
  Rol,
  TrabajoImpresion,
  Usuario,
  Venta,
};

/** Las 16 tablas del modelo + la tabla técnica TRABAJO_IMPRESION. */
export const ENTIDADES = [
  Rol,
  Usuario,
  Mesa,
  Pedido,
  Comanda,
  DetallePedido,
  Venta,
  Pago,
  Caja,
  MovimientoCaja,
  Categoria,
  ProductoMenu,
  Proveedor,
  InventarioLote,
  MovimientoInventario,
  ConteoFisico,
  TrabajoImpresion,
  Configuracion,
];
