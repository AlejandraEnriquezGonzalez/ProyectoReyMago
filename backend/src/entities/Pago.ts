import { Check, Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { METODOS_PAGO, enLista, type MetodoPago } from './enums';
import { Caja } from './Caja';
import { Venta } from './Venta';

/** Cada pago recibido por una venta; permite pago mixto. */
@Entity('pago')
@Check('chk_pago_metodo', enLista('metodo_pago', METODOS_PAGO))
@Check('chk_pago_monto', '`monto` > 0')
export class Pago {
  @PrimaryGeneratedColumn()
  idPago: number;

  @Column({ type: 'int' })
  idVenta: number;

  @ManyToOne(() => Venta, (v) => v.pagos, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_venta' })
  venta: Venta;

  /** Turno de caja que recibió el pago. */
  @Column({ type: 'int' })
  idCaja: number;

  @ManyToOne(() => Caja, (c) => c.pagos, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_caja' })
  caja: Caja;

  @Column({ type: 'varchar', length: 10 })
  metodoPago: MetodoPago;

  @Column({ type: 'int' })
  monto: number;
}
