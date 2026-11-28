import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ESTADOS_PEDIDO, TIPOS_PEDIDO, enLista, type EstadoPedido, type TipoPedido } from './enums';
import { Comanda } from './Comanda';
import { Mesa } from './Mesa';
import { Usuario } from './Usuario';
import { Venta } from './Venta';

/** Atención de una mesa o pedido para llevar, desde que se abre hasta que se paga o cancela. */
@Entity('pedido')
@Index('uq_pedido_numero_diario', ['fechaOperacion', 'numeroPedido'], { unique: true })
@Index('idx_pedido_estado', ['estadoPedido'])
@Check('chk_pedido_tipo', enLista('tipo_pedido', TIPOS_PEDIDO))
@Check('chk_pedido_estado', enLista('estado_pedido', ESTADOS_PEDIDO))
@Check(
  'chk_pedido_mesa_segun_tipo',
  "(`tipo_pedido` = 'Mesa' AND `id_mesa` IS NOT NULL) OR (`tipo_pedido` = 'Para Llevar' AND `id_mesa` IS NULL)",
)
@Check('chk_pedido_comensales', '`cantidad_comensales` IS NULL OR `cantidad_comensales` > 0')
@Check('chk_pedido_numero', '`numero_pedido` > 0')
export class Pedido {
  @PrimaryGeneratedColumn()
  idPedido: number;

  /** Número visible en sala y caja; correlativo diario. */
  @Column({ type: 'int' })
  numeroPedido: number;

  @Column({ type: 'varchar', length: 15 })
  tipoPedido: TipoPedido;

  @Column({ type: 'int', nullable: true })
  idMesa: number | null;

  @ManyToOne(() => Mesa, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_mesa' })
  mesa: Mesa | null;

  /** Quien atiende: el garzón, o la cajera en pedidos tomados en caja. */
  @Column({ type: 'int' })
  idUsuario: number;

  @ManyToOne(() => Usuario, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_usuario' })
  usuario: Usuario;

  /**
   * Agregado: verdadero si la mesa la abrió Administrador, Jefe de Local o Cajero.
   * Esas ventas y propinas se atribuyen a Caja y no a un garzón en los reportes.
   */
  @Column({ type: 'boolean', default: false })
  vinculadoCaja: boolean;

  @Column({ type: 'int', nullable: true })
  cantidadComensales: number | null;

  @Column({ type: 'varchar', length: 20, default: 'Abierto' })
  estadoPedido: EstadoPedido;

  @Column({ type: 'datetime' })
  fechaHoraApertura: Date;

  @Column({ type: 'datetime', nullable: true })
  fechaHoraCierre: Date | null;

  /** Columna calculada por MySQL: día de operación, para el correlativo diario único. */
  @Column({
    type: 'date',
    generatedType: 'STORED',
    asExpression: 'cast(`fecha_hora_apertura` as date)',
    insert: false,
    update: false,
  })
  fechaOperacion: string;

  @OneToMany(() => Comanda, (c) => c.pedido)
  comandas: Comanda[];

  @OneToOne(() => Venta, (v) => v.pedido)
  venta: Venta | null;
}
