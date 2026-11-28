import { z } from 'zod';
import { DESTINOS, ESTADOS_COMANDA } from '../../entities';

const observacion = z
  .string()
  .trim()
  .max(200, 'La observación no puede superar 200 caracteres')
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();

const motivo = z
  .string({ message: 'Indica el motivo' })
  .trim()
  .min(3, 'Indica el motivo (mínimo 3 caracteres)')
  .max(150, 'El motivo no puede superar 150 caracteres');

export const enviarComandaSchema = z.object({
  items: z
    .array(
      z.object({
        idProducto: z.number().int().positive(),
        cantidad: z
          .number({ message: 'Cantidad inválida' })
          .int('La cantidad debe ser entera')
          .min(1, 'La cantidad mínima es 1')
          .max(999, 'La cantidad máxima es 999'),
      }),
      { message: 'Agrega al menos un producto' },
    )
    .min(1, 'Agrega al menos un producto')
    .max(100, 'Demasiados productos en un solo envío'),
  observacion,
});
export type EnviarComandaDto = z.infer<typeof enviarComandaSchema>;

export const anularLineasSchema = z.object({
  lineas: z
    .array(
      z.object({
        idDetallePedido: z.number().int().positive(),
        /** Si se omite, se anula la línea completa. */
        cantidad: z.number().int().min(1).optional(),
      }),
    )
    .min(1, 'Selecciona al menos una línea'),
  motivo,
});
export type AnularLineasDto = z.infer<typeof anularLineasSchema>;

export const cancelarPedidoSchema = z.object({ motivo });

export const filtrosComandasSchema = z.object({
  estado: z.enum(ESTADOS_COMANDA).optional(),
  destino: z.enum(DESTINOS).optional(),
});
