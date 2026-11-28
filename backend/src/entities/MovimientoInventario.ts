import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { TIPOS_MOVIMIENTO_INVENTARIO, enLista, type TipoMovimientoInventario } from './enums';
import { DetallePedido } from './DetallePedido';
import { InventarioLote } from './InventarioLote';
import { Usuario } from './Usuario';

/** Bitácora de cada entrada y salida de stock por lote (RF-11). */
@Entity('movimiento_inventario')
@Index('uq_movimiento_venta_lote', ['idDetallePedido', 'idLote'], { unique: true }) // evita rebajas duplicadas
@Index('idx_movimiento_fecha', ['fechaHora'])
@Check('chk_movinv_tipo', enLista('tipo_movimiento', TIPOS_MOVIMIENTO_INVENTARIO))
@Check('chk_movinv_cantidad', '`cantidad` <> 0')
@Check('chk_movinv_motivo_merma', "`tipo_movimiento` <> 'Merma' OR `motivo` IS NOT NULL")
@Check('chk_movinv_detalle_venta', "(`tipo_movimiento` = 'Venta') = (`id_detalle_pedido` IS NOT NULL)")
export class MovimientoInventario {
  @PrimaryGeneratedColumn()
  idMovimiento: number;

  @Column({ type: 'int' })
  idLote: number;

  @ManyToOne(() => InventarioLote, (l) => l.movimientos, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_lote' })
  lote: InventarioLote;

  /** Solo en movimientos de tipo Venta. */
  @Column({ type: 'int', nullable: true })
  idDetallePedido: number | null;

  @ManyToOne(() => DetallePedido, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_detalle_pedido' })
  detallePedido: DetallePedido | null;

  /** Quien registra o confirma el movimiento. */
  @Column({ type: 'int' })
  idUsuario: number;

  @ManyToOne(() => Usuario, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_usuario' })
  usuario: Usuario;

  @Column({ type: 'varchar', length: 10 })
  tipoMovimiento: TipoMovimientoInventario;

  @Column({ type: 'varchar', length: 100, nullable: true })
  motivo: string | null;

  /** Con signo: positivo entra, negativo sale. */
  @Column({ type: 'int' })
  cantidad: number;

  @Column({ type: 'datetime' })
  fechaHora: Date;

  @Column({ type: 'varchar', length: 200, nullable: true })
  observacion: string | null;
}
