import { z } from 'zod';
import { METODOS_PAGO } from '../../entities';
import { enviarComandaSchema } from '../pedidos/pedidos.schemas';

const entero = (campo: string, min: number) =>
  z
    .number({ message: `${campo} debe ser un número` })
    .int(`${campo} debe ser un número entero de pesos`)
    .min(min, `${campo} debe ser ${min === 0 ? 'cero o más' : 'mayor que cero'}`)
    .max(100_000_000, `${campo} es demasiado alto`);

export const cobroSchema = z.object({
  propina: entero('La propina', 0),
  pagos: z
    .array(
      z.object({
        metodoPago: z.enum(METODOS_PAGO, { message: 'Medio de pago inválido (Efectivo, Débito o Crédito)' }),
        monto: entero('El monto', 1),
      }),
      { message: 'Indica cómo se paga' },
    )
    .min(1, 'Indica al menos un pago')
    .max(5, 'Máximo 5 pagos por venta'),
});
export type CobroDto = z.infer<typeof cobroSchema>;

/** Pedido para llevar: productos + cobro en un solo paso (se paga al emitir). */
export const paraLlevarSchema = enviarComandaSchema.extend(cobroSchema.shape);
export type ParaLlevarDto = z.infer<typeof paraLlevarSchema>;
