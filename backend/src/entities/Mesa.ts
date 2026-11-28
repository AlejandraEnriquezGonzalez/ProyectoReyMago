import { Check, Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { ESTADOS_MESA, enLista, type EstadoMesa } from './enums';
import { Usuario } from './Usuario';

/** Mesas del local. El ID es el número visible de la mesa. */
@Entity('mesa')
@Check('chk_mesa_capacidad', '`capacidad_personas` > 0')
@Check('chk_mesa_estado', enLista('estado', ESTADOS_MESA))
export class Mesa {
  @PrimaryColumn({ type: 'int' })
  idMesa: number;

  @Column({ type: 'varchar', length: 40 })
  ubicacion: string;

  @Column({ type: 'int' })
  capacidadPersonas: number;

  @Column({ type: 'varchar', length: 20, default: 'Disponible' })
  estado: EstadoMesa;

  /** Garzón asignado ahora; vacío si la mesa está libre. */
  @Column({ type: 'int', nullable: true })
  idUsuario: number | null;

  @ManyToOne(() => Usuario, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_usuario' })
  usuario: Usuario | null;
}
