import { z } from 'zod';
import { ROLES } from '../../entities';
import { formatearRut, validarRut } from '../../utils/rut';

/** Mínimo 8 caracteres, con al menos una letra y un número (RNF-05). */
export const passwordSchema = z
  .string()
  .min(8, 'La contraseña debe tener al menos 8 caracteres')
  .max(72, 'La contraseña no puede superar 72 caracteres')
  .regex(/[A-Za-zÁÉÍÓÚáéíóúÑñ]/, 'La contraseña debe incluir al menos una letra')
  .regex(/\d/, 'La contraseña debe incluir al menos un número');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(80, 'El correo no puede superar 80 caracteres')
  .pipe(z.email('Correo electrónico inválido'));

const rutSchema = z
  .string()
  .trim()
  .refine(validarRut, 'RUT inválido (revisa el dígito verificador)')
  .transform(formatearRut);

const nombreSchema = z
  .string()
  .trim()
  .min(2, 'El nombre debe tener entre 2 y 60 caracteres')
  .max(60, 'El nombre debe tener entre 2 y 60 caracteres');

const rolSchema = z.enum(ROLES, { message: `Rol inválido. Valores: ${ROLES.join(', ')}` });

export const crearUsuarioSchema = z.object({
  rut: rutSchema,
  nombre: nombreSchema,
  email: emailSchema,
  rol: rolSchema,
  password: passwordSchema,
  estado: z.boolean().default(true),
});
export type CrearUsuarioDto = z.infer<typeof crearUsuarioSchema>;

export const actualizarUsuarioSchema = z
  .object({
    rut: rutSchema,
    nombre: nombreSchema,
    email: emailSchema,
    rol: rolSchema,
  })
  .partial()
  .refine((d) => Object.keys(d).length > 0, 'No hay datos para actualizar');
export type ActualizarUsuarioDto = z.infer<typeof actualizarUsuarioSchema>;

export const estadoSchema = z.object({ estado: z.boolean({ message: 'estado debe ser verdadero o falso' }) });

export const resetPasswordSchema = z.object({ password: passwordSchema });
