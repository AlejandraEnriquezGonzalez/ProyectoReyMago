import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { DESTINOS, ESTADOS_COMANDA, enLista, type Destino, type EstadoComanda } from './enums';
import { DetallePedido } from './DetallePedido';
import { Pedido } from './Pedido';

/** Tanda de productos enviada a Cocina o Barra. Cada envío crea una comanda por destino. */
@Entity('comanda')
@Index('idx_comanda_fifo', ['destino', 'estadoPreparacion', 'fechaHoraEnvio'])
@Check('chk_comanda_destino', enLista('destino', DESTINOS))
@Check('chk_comanda_estado', enLista('estado_preparacion', ESTADOS_COMANDA))
export class Comanda {
  @PrimaryGeneratedColumn()
  idComanda: number;

  @Column({ type: 'int' })
  idPedido: number;

  @ManyToOne(() => Pedido, (p) => p.comandas, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_pedido' })
  pedido: Pedido;

  /** Área e impresora a la que va la comanda (agregado técnico, ver docs/decisiones-modelo.md). */
  @Column({ type: 'varchar', length: 10 })
  destino: Destino;

  @Column({ type: 'varchar', length: 20, default: 'En Preparación' })
  estadoPreparacion: EstadoComanda;

  @Column({ type: 'datetime' })
  fechaHoraEnvio: Date;

  @Column({ type: 'varchar', length: 200, nullable: true })
  observacion: string | null;

  @OneToMany(() => DetallePedido, (d) => d.comanda)
  detalles: DetallePedido[];
}
