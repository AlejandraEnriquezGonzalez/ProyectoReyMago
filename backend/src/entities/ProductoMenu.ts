import { Check, Column, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { Categoria } from './Categoria';
import { InventarioLote } from './InventarioLote';

/** Catálogo de venta. No se borran productos: se dejan no disponibles. */
@Entity('producto_menu')
@Check('chk_producto_precio', '`precio_venta` BETWEEN 1 AND 1000000')
@Check('chk_producto_stock_minimo', '`stock_minimo` IS NULL OR `stock_minimo` >= 0')
@Check('chk_producto_stock_minimo_si_controla', '`controla_inventario` = 0 OR `stock_minimo` IS NOT NULL')
export class ProductoMenu {
  @PrimaryGeneratedColumn()
  idProducto: number;

  /** Único sin distinguir mayúsculas (collation utf8mb4_0900_ai_ci). */
  @Column({ type: 'varchar', length: 60, unique: true })
  nombre: string;

  @Column({ type: 'int' })
  idCategoria: number;

  @ManyToOne(() => Categoria, (c) => c.productos, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_categoria' })
  categoria: Categoria;

  /** Precio vigente con IVA incluido, en pesos enteros. */
  @Column({ type: 'int' })
  precioVenta: number;

  /** Verdadero si el producto descuenta stock de lotes. */
  @Column({ type: 'boolean', default: false })
  controlaInventario: boolean;

  /** Obligatorio si controla inventario; base de la alerta de stock bajo. */
  @Column({ type: 'int', nullable: true })
  stockMinimo: number | null;

  @Column({ type: 'boolean', default: true })
  disponibilidad: boolean;

  @OneToMany(() => InventarioLote, (l) => l.producto)
  lotes: InventarioLote[];
}
