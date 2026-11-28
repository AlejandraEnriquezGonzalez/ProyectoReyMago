import { Check, Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { TIPOS_MOVIMIENTO_CAJA, enLista, type TipoMovimientoCaja } from './enums';
import { Caja } from './Caja';

/** Entradas y salidas de efectivo que no vienen de una venta. */
@Entity('movimiento_caja')
@Check('chk_movcaja_tipo', enLista('tipo', TIPOS_MOVIMIENTO_CAJA))
@Check('chk_movcaja_monto', '`monto` > 0')
export class MovimientoCaja {
  @PrimaryGeneratedColumn()
  idMovimiento: number;

  @Column({ type: 'int' })
  idCaja: number;

  @ManyToOne(() => Caja, (c) => c.movimientos, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_caja' })
  caja: Caja;

  /** Deposito (entra efectivo) o Pago Proveedor (sale efectivo). */
  @Column({ type: 'varchar', length: 20 })
  tipo: TipoMovimientoCaja;

  @Column({ type: 'int' })
  monto: number;

  @Column({ type: 'varchar', length: 200, nullable: true })
  motivo: string | null;

  @Column({ type: 'datetime' })
  fechaHora: Date;
}
