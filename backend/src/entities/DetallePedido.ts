import { Check, Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { ESTADOS_DETALLE, enLista, type EstadoDetalle } from './enums';
import { Comanda } from './Comanda';
import { ProductoMenu } from './ProductoMenu';

/** Una línea de producto dentro de una comanda. Cancelar cambia el estado; no se borra. */
@Entity('detalle_pedido')
@Check('chk_detalle_cantidad', '`cantidad` BETWEEN 1 AND 999')
@Check('chk_detalle_precio', '`precio_unitario_cobrado` >= 0')
@Check('chk_detalle_estado', enLista('estado', ESTADOS_DETALLE))
export class DetallePedido {
  @PrimaryGeneratedColumn()
  idDetallePedido: number;

  @Column({ type: 'int' })
  idComanda: number;

  @ManyToOne(() => Comanda, (c) => c.detalles, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_comanda' })
  comanda: Comanda;

  @Column({ type: 'int' })
  idProducto: number;

  @ManyToOne(() => ProductoMenu, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_producto' })
  producto: ProductoMenu;

  @Column({ type: 'int' })
  cantidad: number;

  /** Precio copiado del catálogo al agregar la línea; no cambia después (RF-05). */
  @Column({ type: 'int' })
  precioUnitarioCobrado: number;

  @Column({ type: 'varchar', length: 10, default: 'Activo' })
  estado: EstadoDetalle;
}
