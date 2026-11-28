import { Router } from 'express';
import { z } from 'zod';
import { AppDataSource } from '../../config/data-source';
import { Configuracion } from '../../entities';
import { autenticar, requierePermiso } from '../../middlewares/auth';
import { validarBody } from '../../middlewares/validar';
import { HttpError } from '../../utils/http-error';

/** Horario de atención (por defecto 12:00 a 21:00). Base de la ocupación de mesas (RF-12). */
export const HORARIO_POR_DEFECTO = { horaApertura: '12:00', horaCierre: '21:00' };

const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida (formato HH:MM)');
const horarioSchema = z.object({ horaApertura: hora, horaCierre: hora });

export const minutosDe = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export async function obtenerHorario(): Promise<{ horaApertura: string; horaCierre: string }> {
  const filas = await AppDataSource.getRepository(Configuracion).find();
  const valor = (clave: string) => filas.find((f) => f.clave === clave)?.valor;
  return {
    horaApertura: valor('hora_apertura') ?? HORARIO_POR_DEFECTO.horaApertura,
    horaCierre: valor('hora_cierre') ?? HORARIO_POR_DEFECTO.horaCierre,
  };
}

export async function guardarHorario(h: { horaApertura: string; horaCierre: string }) {
  if (minutosDe(h.horaCierre) <= minutosDe(h.horaApertura)) {
    throw new HttpError(400, 'La hora de cierre debe ser posterior a la de apertura', {
      horaCierre: ['Debe ser posterior a la hora de apertura'],
    });
  }
  await AppDataSource.getRepository(Configuracion).save([
    { clave: 'hora_apertura', valor: h.horaApertura },
    { clave: 'hora_cierre', valor: h.horaCierre },
  ]);
  return obtenerHorario();
}

/** /api/configuracion/horario — lo leen quienes ven reportes; solo el Administrador lo cambia. */
export const configuracionRouter = Router();
configuracionRouter.use(autenticar);
configuracionRouter.get('/horario', requierePermiso('reportes:ver'), async (_req, res) => {
  res.json(await obtenerHorario());
});
configuracionRouter.put(
  '/horario',
  requierePermiso('usuarios:gestionar'),
  validarBody(horarioSchema),
  async (req, res) => {
    res.json(await guardarHorario(req.body));
  },
);
