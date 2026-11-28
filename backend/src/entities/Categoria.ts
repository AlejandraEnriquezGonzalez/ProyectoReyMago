import { Check, Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { DESTINOS, enLista, type Destino } from './enums';
import { ProductoMenu } from './ProductoMenu';

/** Agrupa productos y decide a qué impresora (Cocina o Barra) va cada línea. */
@Entity('categoria')
@Check('chk_categoria_impresora', enLista('impresora_destino', DESTINOS))
export class Categoria {
  @PrimaryGeneratedColumn()
  idCategoria: number;

  @Column({ type: 'varchar', length: 40, unique: true })
  nombreCategoria: string;

  @Column({ type: 'varchar', length: 10 })
  impresoraDestino: Destino;

  @OneToMany(() => ProductoMenu, (p) => p.categoria)
  productos: ProductoMenu[];
}
