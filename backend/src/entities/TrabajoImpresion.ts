import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import {
  DESTINOS,
  ESTADOS_IMPRESION,
  TIPOS_IMPRESION,
  enLista,
  type Destino,
  type EstadoImpresion,
  type TipoImpresion,
} from './enums';
import { Comanda } from './Comanda';
import { Venta } from './Venta';

/** Tabla técnica: cola de impresión que consume el agente local (fuera del modelo de negocio). */
@Entity('trabajo_impresion')
@Index('idx_impresion_cola', ['estado', 'fechaCreacion'])
@Check('chk_impresion_tipo', enLista('tipo', TIPOS_IMPRESION))
@Check('chk_impresion_destino', enLista('destino', DESTINOS))
@Check('chk_impresion_estado', enLista('estado', ESTADOS_IMPRESION))
// Un trabajo es de una comanda (comanda/anulación) o de una venta (comprobante), nunca de ambas.
@Check(
  'chk_impresion_origen',
  "(`tipo` = 'Comprobante' AND `id_venta` IS NOT NULL AND `id_comanda` IS NULL) OR (`tipo` <> 'Comprobante' AND `id_comanda` IS NOT NULL AND `id_venta` IS NULL)",
)
export class TrabajoImpresion {
  @PrimaryGeneratedColumn()
  idTrabajo: number;

  @Column({ type: 'int', nullable: true })
  idComanda: number | null;

  @ManyToOne(() => Comanda, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_comanda' })
  comanda: Comanda | null;

  /** Venta del comprobante interno (solo en trabajos de tipo Comprobante). */
  @Column({ type: 'int', nullable: true })
  idVenta: number | null;

  @ManyToOne(() => Venta, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_venta' })
  venta: Venta | null;

  @Column({ type: 'varchar', length: 15 })
  tipo: TipoImpresion;

  @Column({ type: 'varchar', length: 10 })
  destino: Destino;

  /** Datos ya armados del ticket (mesa, N° pedido, garzón, hora, productos, observación). */
  @Column({ type: 'json' })
  contenido: Record<string, unknown>;

  @Column({ type: 'varchar', length: 10, default: 'Pendiente' })
  estado: EstadoImpresion;

  @Column({ type: 'int', default: 0 })
  intentos: number;

  @Column({ type: 'varchar', length: 255, nullable: true })
  ultimoError: string | null;

  @Column({ type: 'datetime' })
  fechaCreacion: Date;

  @Column({ type: 'datetime', nullable: true })
  fechaImpresion: Date | null;
}
