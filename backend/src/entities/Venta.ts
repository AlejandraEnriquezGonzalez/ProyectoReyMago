import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Pago } from './Pago';
import { Pedido } from './Pedido';

/** Registro interno de la venta cobrada: una sola por pedido (RNF-03). */
@Entity('venta')
@Index('idx_venta_fecha_pago', ['fechaHoraPago'])
@Check('chk_venta_montos', '`subtotal_neto` >= 0 AND `monto_iva` >= 0 AND `propina` >= 0')
@Check('chk_venta_total', '`total_pagado` = `subtotal_neto` + `monto_iva` + `propina`')
export class Venta {
  @PrimaryGeneratedColumn()
  idVenta: number;

  @Column({ type: 'int' })
  idPedido: number;

  @OneToOne(() => Pedido, (p) => p.venta, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_pedido' })
  pedido: Pedido;

  /** Neto sin IVA de las líneas activas (los precios de carta incluyen IVA). */
  @Column({ type: 'int' })
  subtotalNeto: number;

  @Column({ type: 'int' })
  montoIva: number;

  @Column({ type: 'int', default: 0 })
  propina: number;

  @Column({ type: 'int' })
  totalPagado: number;

  /** Momento de confirmar el pago; dispara el descuento de inventario. */
  @Column({ type: 'datetime' })
  fechaHoraPago: Date;

  @OneToMany(() => Pago, (p) => p.venta)
  pagos: Pago[];
}
