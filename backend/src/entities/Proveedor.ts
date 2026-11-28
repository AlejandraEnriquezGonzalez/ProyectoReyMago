import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { InventarioLote } from './InventarioLote';

/** Lista de proveedores. */
@Entity('proveedor')
export class Proveedor {
  @PrimaryGeneratedColumn()
  idProveedor: number;

  @Column({ type: 'varchar', length: 60, unique: true })
  nombreProveedor: string;

  @OneToMany(() => InventarioLote, (l) => l.proveedor)
  lotes: InventarioLote[];
}
