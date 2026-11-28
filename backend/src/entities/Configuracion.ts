import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * Tabla técnica: parámetros del local editables por el Administrador (clave → valor).
 * Hoy: hora_apertura y hora_cierre (HH:MM), usadas para calcular la ocupación de mesas (RF-12).
 */
@Entity('configuracion')
export class Configuracion {
  @PrimaryColumn({ type: 'varchar', length: 50 })
  clave: string;

  @Column({ type: 'varchar', length: 200 })
  valor: string;
}
