import { Check, Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { ESTADOS_CONTEO, enLista, type EstadoConteo } from './enums';
import { InventarioLote } from './InventarioLote';
import { MovimientoInventario } from './MovimientoInventario';
import { Usuario } from './Usuario';

/** Conteo de un lote para contrastar el stock del sistema con lo que hay en bodega (RF-15). */
@Entity('conteo_fisico')
@Check('chk_conteo_contada', '`cantidad_contada` >= 0')
@Check('chk_conteo_diferencia', '`diferencia` = `cantidad_contada` - `stock_sistema`')
@Check('chk_conteo_estado', enLista('estado', ESTADOS_CONTEO))
export class ConteoFisico {
  @PrimaryGeneratedColumn()
  idConteo: number;

  @Column({ type: 'int' })
  idLote: number;

  @ManyToOne(() => InventarioLote, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_lote' })
  lote: InventarioLote;

  /** Quien contó. */
  @Column({ type: 'int' })
  idUsuario: number;

  @ManyToOne(() => Usuario, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_usuario' })
  usuario: Usuario;

  @Column({ type: 'datetime' })
  fechaHora: Date;

  /** Copia de Stock_Actual al momento de contar. */
  @Column({ type: 'int' })
  stockSistema: number;

  @Column({ type: 'int' })
  cantidadContada: number;

  /** Cantidad_Contada − Stock_Sistema; negativo es faltante. */
  @Column({ type: 'int' })
  diferencia: number;

  /** Agregado: estado de la conciliación (el ajuste requiere confirmación autorizada). */
  @Column({ type: 'varchar', length: 15, default: 'Pendiente' })
  estado: EstadoConteo;

  /** Agregado: movimiento de Ajuste que aplicó la corrección, para trazabilidad. */
  @Column({ type: 'int', nullable: true })
  idMovimientoAjuste: number | null;

  @ManyToOne(() => MovimientoInventario, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_movimiento_ajuste' })
  movimientoAjuste: MovimientoInventario | null;
}
