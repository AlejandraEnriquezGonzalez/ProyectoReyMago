import { z } from 'zod';
import { DESTINOS } from '../../entities';

const texto = (campo: string, min: number, max: number) =>
  z
    .string({ message: `${campo} es obligatorio` })
    .trim()
    .transform((v) => v.replace(/\s+/g, ' '))
    .pipe(
      z
        .string()
        .min(min, `${campo} debe tener entre ${min} y ${max} caracteres`)
        .max(max, `${campo} debe tener entre ${min} y ${max} caracteres`),
    );

const entero = (campo: string, min: number, max: number) =>
  z
    .number({ message: `${campo} debe ser un número` })
    .int(`${campo} debe ser un número entero, sin decimales`)
    .min(min, `${campo} debe ser al menos ${min.toLocaleString('es-CL')}`)
    .max(max, `${campo} no puede superar ${max.toLocaleString('es-CL')}`);

const destino = z.enum(DESTINOS, { message: 'La impresora destino debe ser Cocina o Barra' });

export const categoriaSchema = z.object({
  nombreCategoria: texto('El nombre', 2, 40),
  impresoraDestino: destino,
});
export const actualizarCategoriaSchema = categoriaSchema.partial();

// Sin valores por defecto: en zod 4 `.partial()` los conserva y una edición parcial los aplicaría.
const productoCampos = z.object({
  nombre: texto('El nombre', 2, 60),
  idCategoria: z.number({ message: 'Selecciona una categoría' }).int().positive('Selecciona una categoría'),
  /** Precio con IVA incluido, en pesos enteros (RNF-01). */
  precioVenta: entero('El precio', 1, 1_000_000),
  controlaInventario: z.boolean(),
  stockMinimo: entero('El stock mínimo', 0, 1_000_000).nullable().optional(),
  disponibilidad: z.boolean(),
});

const stockMinimoSiControla = (d: { controlaInventario?: boolean; stockMinimo?: number | null }) =>
  !d.controlaInventario || (d.stockMinimo !== null && d.stockMinimo !== undefined);
const mensajeStockMinimo = {
  message: 'Indica el stock mínimo para los productos que controlan inventario',
  path: ['stockMinimo'],
};

export const crearProductoSchema = productoCampos
  .extend({ controlaInventario: z.boolean().default(false), disponibilidad: z.boolean().default(true) })
  .refine(stockMinimoSiControla, mensajeStockMinimo);
export type CrearProductoDto = z.infer<typeof crearProductoSchema>;

export const actualizarProductoSchema = productoCampos
  .partial()
  .extend({ confirmarPrecioBajoCosto: z.boolean().optional() })
  .refine(
    (d) => Object.keys(d).some((k) => k !== 'confirmarPrecioBajoCosto'),
    'No hay datos para actualizar',
  );
export type ActualizarProductoDto = z.infer<typeof actualizarProductoSchema>;

export const disponibilidadSchema = z.object({
  disponibilidad: z.boolean({ message: 'disponibilidad debe ser verdadero o falso' }),
});

export const proveedorSchema = z.object({ nombreProveedor: texto('El nombre', 2, 60) });

/**
 * Producto nuevo creado al ingresar mercadería desde Inventario (Admin y Jefe).
 * Siempre controla inventario y queda disponible. Campos planos para mostrar errores por campo.
 */
export const productoDesdeInventarioCampos = {
  productoNombre: texto('El nombre', 2, 60).optional(),
  productoIdCategoria: z
    .number({ message: 'Selecciona una categoría' })
    .int()
    .positive('Selecciona una categoría')
    .optional(),
  productoPrecioVenta: entero('El precio', 1, 1_000_000).optional(),
  productoStockMinimo: entero('El stock mínimo', 0, 1_000_000).optional(),
};
