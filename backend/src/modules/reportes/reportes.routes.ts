import { Router } from 'express';
import { z } from 'zod';
import { autenticar, requierePermiso } from '../../middlewares/auth';
import { fechaLocalISO } from '../../utils/fechas';
import { HttpError } from '../../utils/http-error';
import { catalogoSecciones, generarExcel, SECCIONES } from './reportes.excel';
import { reporte } from './reportes.service';

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (AAAA-MM-DD)');
const consultaSchema = z.object({
  desde: fecha.optional(),
  hasta: fecha.optional(),
  agrupacion: z.enum(['dia', 'semana', 'mes']).default('dia'),
});

/** /api/reportes — dashboards y reportes (RF-12): Administrador y Jefe de Local. */
export const reportesRouter = Router();
reportesRouter.use(autenticar, requierePermiso('reportes:ver'));

reportesRouter.get('/', async (req, res) => {
  const q = consultaSchema.parse(req.query);
  const hoy = fechaLocalISO();
  res.json(await reporte(q.desde ?? hoy, q.hasta ?? hoy, q.agrupacion));
});

/** Secciones disponibles (pestañas, buscador y selector de exportación). */
reportesRouter.get('/secciones', (_req, res) => {
  res.json(catalogoSecciones());
});

/** Excel con las secciones elegidas: ?desde=&hasta=&agrupacion=&secciones=resumen,garzones,... */
reportesRouter.get('/excel', async (req, res) => {
  const q = consultaSchema.parse(req.query);
  const ids = String(req.query.secciones ?? '')
    .split(',')
    .filter((id) => SECCIONES.some((s) => s.id === id));
  if (!ids.length) throw new HttpError(400, 'Selecciona al menos una tabla para exportar');
  const hoy = fechaLocalISO();
  const desde = q.desde ?? hoy;
  const hasta = q.hasta ?? hoy;
  const archivo = await generarExcel(await reporte(desde, hasta, q.agrupacion), ids);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="reporte-rey-mago_${desde}_${hasta}.xlsx"`);
  res.send(archivo);
});
