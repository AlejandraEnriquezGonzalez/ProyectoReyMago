import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { AppDataSource } from './config/data-source';
import { env } from './config/env';
import { errorHandler, notFound } from './middlewares/error-handler';
import { authRouter } from './modules/auth/auth.routes';
import { rolesRouter, usuariosRouter } from './modules/usuarios/usuarios.routes';
import { categoriasRouter, productosRouter, proveedoresRouter } from './modules/menu/menu.routes';
import { mesasRouter } from './modules/mesas/mesas.routes';
import { comandasRouter, pedidosRouter } from './modules/pedidos/pedidos.routes';
import { agenteRouter, impresionRouter } from './modules/impresion/impresion.routes';
import { cajaRouter } from './modules/caja/caja.routes';
import { ventasRouter } from './modules/ventas/ventas.routes';
import { inventarioRouter } from './modules/inventario/inventario.routes';
import { reportesRouter } from './modules/reportes/reportes.routes';
import { configuracionRouter } from './modules/configuracion/configuracion';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          'script-src': ["'self'", 'https://cdn.jsdelivr.net'],
          'style-src': ["'self'", 'https://fonts.googleapis.com', "'unsafe-inline'"],
          'font-src': ["'self'", 'https://fonts.gstatic.com'],
          // Sin HTTPS (servidor de pruebas, NODE_ENV distinto de production) el navegador no debe
          // forzar https en CSS/JS, o la página carga sin estilos. En producción, con HTTPS, se mantiene.
          ...(env.NODE_ENV === 'production' ? {} : { 'upgrade-insecure-requests': null }),
        },
      },
    }),
  );
  app.set('trust proxy', 1); // detrás del balanceador de AWS: IP real del cliente para el límite de intentos
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Chequeo de salud para el balanceador (RNF-06): 503 si no hay conexión con MySQL.
  app.get('/api/health', async (_req, res) => {
    const time = new Date().toISOString();
    try {
      if (!AppDataSource.isInitialized) throw new Error('Base de datos no conectada');
      await AppDataSource.query('SELECT 1');
      res.json({ status: 'ok', db: 'ok', time });
    } catch {
      res.status(503).json({ status: 'error', db: 'sin conexión', time });
    }
  });

  app.use('/api/auth', authRouter);
  app.use('/api/usuarios', usuariosRouter);
  app.use('/api/roles', rolesRouter);
  app.use('/api/categorias', categoriasRouter);
  app.use('/api/productos', productosRouter);
  app.use('/api/proveedores', proveedoresRouter);
  app.use('/api/mesas', mesasRouter);
  app.use('/api/pedidos', pedidosRouter);
  app.use('/api/comandas', comandasRouter);
  app.use('/api/impresion', impresionRouter);
  app.use('/api/agente', agenteRouter);
  app.use('/api/caja', cajaRouter);
  app.use('/api/ventas', ventasRouter);
  app.use('/api/inventario', inventarioRouter);
  app.use('/api/reportes', reportesRouter);
  app.use('/api/configuracion', configuracionRouter);

  app.use('/api', notFound);

  // Frontend estático (mismo origen que la API)
  const frontendDir = path.resolve(__dirname, '../../frontend');
  app.use(
    express.static(frontendDir, {
      extensions: ['html'],
      // El navegador siempre revalida (ETag): tras actualizar el sistema nadie queda con pantallas viejas.
      setHeaders: (res, ruta) => {
        if (/\.(html|js|css)$/.test(ruta)) res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );
  app.get('/', (_req, res) => res.redirect('/pages/inicio.html'));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
