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
import { MovimientoInventario } from './MovimientoInventario';
import { ProductoMenu } from './ProductoMenu';
import { Proveedor } from './Proveedor';

/** Cada ingreso de mercadería. El stock vive por lote y se rebaja con FEFO. */
@Entity('inventario_lote')
@Index('idx_lote_fefo', ['idProducto', 'fechaVencimiento', 'idLote'])
@Check('chk_lote_cantidad_inicial', '`cantidad_inicial` > 0')
@Check('chk_lote_stock', '`stock_actual` BETWEEN 0 AND `cantidad_inicial`')
@Check('chk_lote_costo', '`costo_unitario` >= 0')
@Check(
  'chk_lote_vencimiento',
  '`fecha_vencimiento` IS NULL OR `fecha_vencimiento` >= cast(`fecha_ingreso` as date)',
)
export class InventarioLote {
  @PrimaryGeneratedColumn()
  idLote: number;

  @Column({ type: 'int' })
  idProducto: number;

  @ManyToOne(() => ProductoMenu, (p) => p.lotes, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_producto' })
  producto: ProductoMenu;

  @Column({ type: 'int' })
  idProveedor: number;

  @ManyToOne(() => Proveedor, (p) => p.lotes, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_proveedor' })
  proveedor: Proveedor;

  @Column({ type: 'varchar', length: 30, nullable: true })
  nroDocumentoCompra: string | null;

  @Column({ type: 'int' })
  cantidadInicial: number;

  @Column({ type: 'int' })
  stockActual: number;

  /** Costo de compra por unidad, en pesos enteros. */
  @Column({ type: 'int' })
  costoUnitario: number;

  @Column({ type: 'datetime' })
  fechaIngreso: Date;

  /** Orden FEFO y alerta de vencimiento. Vacía en productos que no vencen. */
  @Column({ type: 'date', nullable: true })
  fechaVencimiento: string | null;

  @OneToMany(() => MovimientoInventario, (m) => m.lote)
  movimientos: MovimientoInventario[];
}
