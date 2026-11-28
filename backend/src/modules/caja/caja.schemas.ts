import { z } from 'zod';
import { TIPOS_MOVIMIENTO_CAJA, TURNOS } from '../../entities';

const monto = (campo: string, min: number) =>
  z
    .number({ message: `${campo} debe ser un número` })
    .int(`${campo} debe ser un número entero de pesos`)
    .min(min, `${campo} debe ser ${min === 0 ? 'cero o más' : 'mayor que cero'}`)
    .max(100_000_000, `${campo} es demasiado alto`);

export const abrirCajaSchema = z.object({
  turno: z.enum(TURNOS, { message: 'El turno debe ser Mañana, Tarde o Noche' }),
  saldoInicial: monto('El saldo inicial', 0),
});

export const movimientoSchema = z
  .object({
    tipo: z.enum(TIPOS_MOVIMIENTO_CAJA, { message: 'El tipo debe ser Deposito o Pago Proveedor' }),
    monto: monto('El monto', 1),
    motivo: z
      .string()
      .trim()
      .max(200, 'El motivo no puede superar 200 caracteres')
      .transform((v) => (v === '' ? null : v))
      .nullable()
      .optional(),
  })
  .refine((d) => d.tipo !== 'Pago Proveedor' || !!d.motivo, {
    message: 'Indica a qué proveedor y por qué se pagó',
    path: ['motivo'],
  });

export const cerrarCajaSchema = z.object({ saldoContado: monto('El efectivo contado', 0) });
