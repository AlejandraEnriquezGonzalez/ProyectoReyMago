import { obtenerSesion, paginaInicio } from '../sesion.js';

// Redirige a la pantalla principal del rol (o al login si no hay sesión).
obtenerSesion().then((u) => location.replace(paginaInicio(u)));
