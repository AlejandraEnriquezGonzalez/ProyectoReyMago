import { z } from 'zod';

const ubicacion = z
  .string()
  .trim()
  .min(2, 'La ubicación debe tener entre 2 y 40 caracteres')
  .max(40, 'La ubicación debe tener entre 2 y 40 caracteres');
const capacidad = z
  .number({ message: 'La capacidad debe ser un número' })
  .int('La capacidad debe ser un número entero')
  .min(1, 'La capacidad debe ser al menos 1')
  .max(50, 'La capacidad no puede superar 50');

export const crearMesaSchema = z.object({
  idMesa: z
    .number({ message: 'Indica el número de mesa' })
    .int()
    .min(1, 'Número de mesa inválido')
    .max(999, 'Número de mesa inválido'),
  ubicacion,
  capacidadPersonas: capacidad,
});

export const actualizarMesaSchema = z
  .object({ ubicacion, capacidadPersonas: capacidad })
  .partial()
  .refine((d) => Object.keys(d).length > 0, 'No hay datos para actualizar');

export const comensalesSchema = z.object({
  cantidadComensales: z
    .number({ message: 'Indica la cantidad de comensales' })
    .int('La cantidad de comensales debe ser un número entero')
    .min(1, 'Debe haber al menos 1 comensal')
    .max(50, 'Máximo 50 comensales'),
});
