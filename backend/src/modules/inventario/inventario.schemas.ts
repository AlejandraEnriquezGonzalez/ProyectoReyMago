import { z } from 'zod';
import { MOTIVOS_MERMA, TIPOS_MOVIMIENTO_INVENTARIO } from '../../entities';
import { productoDesdeInventarioCampos } from '../menu/menu.schemas';

const entero = (campo: string, min: number, max = 1_000_000) =>
  z
    .number({ message: `${campo} debe ser un número` })
    .int(`${campo} debe ser un número entero`)
    .min(min, `${campo} debe ser ${min === 0 ? 'cero o más' : `al menos ${min}`}`)
    .max(max, `${campo} es demasiado alto`);

const fechaISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (formato AAAA-MM-DD)');
const textoOpcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

/**
 * RF-09: ingreso de mercadería como lote nuevo. Se indica un producto existente (idProducto)
 * o se crea uno nuevo en el mismo paso (campos producto*).
 */
export const ingresoLoteSchema = z
  .object({
    idProducto: z.number({ message: 'Selecciona un producto' }).int().positive().optional(),
    ...productoDesdeInventarioCampos,
    idProveedor: z.number().int().positive().optional(),
    /** Si se indica, se crea el proveedor (o se usa el existente con ese nombre). */
    nuevoProveedor: textoOpcional(60),
    nroDocumentoCompra: textoOpcional(30),
    cantidad: entero('La cantidad', 1),
    costoUnitario: entero('El costo unitario', 0),
    fechaVencimiento: fechaISO.nullable().optional(),
    /** Se envía en true cuando la persona acepta la alerta de precio bajo el costo. */
    confirmarPrecioBajoCosto: z.boolean().optional(),
  })
  .refine((d) => d.idProveedor || d.nuevoProveedor, {
    message: 'Selecciona o escribe un proveedor',
    path: ['idProveedor'],
  })
  .superRefine((d, ctx) => {
    if (d.idProducto) return;
    const faltan: [keyof typeof d, string][] = [
      ['productoNombre', 'Escribe el nombre del producto'],
      ['productoIdCategoria', 'Selecciona una categoría'],
      ['productoPrecioVenta', 'Indica el precio de venta (con IVA)'],
      ['productoStockMinimo', 'Indica el stock mínimo'],
    ];
    for (const [campo, mensaje] of faltan) {
      if (d[campo] === undefined) ctx.addIssue({ code: 'custom', message: mensaje, path: [campo] });
    }
  });
export type IngresoLoteDto = z.infer<typeof ingresoLoteSchema>;

export const mermaSchema = z
  .object({
    idLote: z.number({ message: 'Selecciona el lote' }).int().positive(),
    cantidad: entero('La cantidad', 1),
    motivo: z.enum(MOTIVOS_MERMA, { message: `Motivo inválido. Valores: ${MOTIVOS_MERMA.join(', ')}` }),
    observacion: textoOpcional(200),
  })
  .refine((d) => d.motivo !== 'Otro' || !!d.observacion, {
    message: 'Describe qué pasó',
    path: ['observacion'],
  });
export type MermaDto = z.infer<typeof mermaSchema>;

export const conteoSchema = z.object({
  idLote: z.number({ message: 'Selecciona el lote' }).int().positive(),
  cantidadContada: entero('La cantidad contada', 0),
});

export const confirmarConteoSchema = z.object({
  motivo: z
    .string({ message: 'Indica el motivo del ajuste' })
    .trim()
    .min(3, 'Indica el motivo del ajuste')
    .max(100, 'Máximo 100 caracteres'),
});

export const regularizarSchema = z.object({
  idDetallePedido: z.number().int().positive(),
  idLote: z.number({ message: 'Selecciona el lote' }).int().positive(),
  cantidad: entero('La cantidad', 1),
});

export const filtrosMovimientosSchema = z.object({
  producto: z.coerce.number().int().positive().optional(),
  lote: z.coerce.number().int().positive().optional(),
  tipo: z.enum(TIPOS_MOVIMIENTO_INVENTARIO).optional(),
  desde: fechaISO.optional(),
  hasta: fechaISO.optional(),
  limite: z.coerce.number().int().min(1).max(500).default(200),
});
