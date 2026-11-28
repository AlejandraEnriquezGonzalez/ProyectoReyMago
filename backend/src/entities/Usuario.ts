import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Rol } from './Rol';

/** Trabajadores que usan el sistema. No se borran: se desactivan (estado = false). */
@Entity('usuario')
export class Usuario {
  @PrimaryGeneratedColumn()
  idUsuario: number;

  @Column({ type: 'int' })
  idRol: number;

  @ManyToOne(() => Rol, (r) => r.usuarios, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_rol' })
  rol: Rol;

  /** Formato 12.345.678-9 (RNF-02: único). */
  @Column({ type: 'varchar', length: 12, unique: true })
  rut: string;

  @Column({ type: 'varchar', length: 60 })
  nombre: string;

  /** Se usa para iniciar sesión (RNF-02: único). */
  @Column({ type: 'varchar', length: 80, unique: true })
  email: string;

  /** Solo el hash bcrypt, nunca el texto (RNF-05). No se selecciona por defecto. */
  @Column({ name: 'contrasena', type: 'varchar', length: 255, select: false })
  contrasena: string;

  /** Activo / Inactivo. Un usuario inactivo no puede iniciar sesión. */
  @Column({ type: 'boolean', default: true })
  estado: boolean;
}
