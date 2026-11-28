import { Check, Column, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { ESTADOS_CAJA, TURNOS, enLista, type EstadoCaja, type Turno } from './enums';
import { MovimientoCaja } from './MovimientoCaja';
import { Pago } from './Pago';
import { Usuario } from './Usuario';

/** Turno de caja con apertura, cierre y arqueo. Solo puede haber una caja abierta. */
@Entity('caja')
@Check('chk_caja_turno', enLista('turno', TURNOS))
@Check('chk_caja_estado', enLista('estado', ESTADOS_CAJA))
@Check('chk_caja_saldos', '`saldo_inicial` >= 0 AND (`saldo_contado` IS NULL OR `saldo_contado` >= 0)')
export class Caja {
  @PrimaryGeneratedColumn()
  idCaja: number;

  /** Cajero responsable del turno. */
  @Column({ type: 'int' })
  idUsuario: number;

  @ManyToOne(() => Usuario, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_usuario' })
  usuario: Usuario;

  @Column({ type: 'varchar', length: 10 })
  turno: Turno;

  @Column({ type: 'varchar', length: 10, default: 'Abierta' })
  estado: EstadoCaja;

  @Column({ type: 'int' })
  saldoInicial: number;

  /** Efectivo contado al cerrar; vacío mientras la caja está abierta. */
  @Column({ type: 'int', nullable: true })
  saldoContado: number | null;

  /** Fecha y hora de apertura. */
  @Column({ type: 'datetime' })
  fechaHora: Date;

  /** Fecha y hora de cierre (agregado para auditoría del turno). */
  @Column({ type: 'datetime', nullable: true })
  fechaHoraCierre: Date | null;

  /** Columna calculada: vale 1 solo si está abierta; su índice único impide dos cajas abiertas. */
  @Column({
    type: 'tinyint',
    nullable: true,
    unique: true,
    generatedType: 'STORED',
    asExpression: "(case when `estado` = 'Abierta' then 1 else null end)",
    insert: false,
    update: false,
  })
  cajaAbiertaUnica: number | null;

  @OneToMany(() => Pago, (p) => p.caja)
  pagos: Pago[];

  @OneToMany(() => MovimientoCaja, (m) => m.caja)
  movimientos: MovimientoCaja[];
}
