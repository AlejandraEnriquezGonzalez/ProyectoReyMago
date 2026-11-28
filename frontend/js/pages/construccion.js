import { paginaEnConstruccion } from '../layout.js';

const { activo, permiso, titulo, fase } = document.body.dataset;
paginaEnConstruccion({ activo, permiso, titulo, fase });
