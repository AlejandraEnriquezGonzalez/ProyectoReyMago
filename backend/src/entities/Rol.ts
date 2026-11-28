import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import type { NombreRol } from './enums';
import { Usuario } from './Usuario';

/** Perfiles de acceso del personal. */
@Entity('rol')
export class Rol {
  @PrimaryGeneratedColumn()
  idRol: number;

  @Column({ type: 'varchar', length: 30, unique: true })
  nombreRol: NombreRol;

  @OneToMany(() => Usuario, (u) => u.rol)
  usuarios: Usuario[];
}
