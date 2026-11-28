import { z } from 'zod';
import { passwordSchema } from '../usuarios/usuarios.schemas';

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, 'Ingresa tu correo').max(80),
  password: z.string().min(1, 'Ingresa tu contraseña').max(72),
});

export const cambiarPasswordSchema = z
  .object({
    passwordActual: z.string().min(1, 'Ingresa tu contraseña actual'),
    passwordNueva: passwordSchema,
  })
  .refine((d) => d.passwordActual !== d.passwordNueva, {
    message: 'La nueva contraseña debe ser distinta de la actual',
    path: ['passwordNueva'],
  });
