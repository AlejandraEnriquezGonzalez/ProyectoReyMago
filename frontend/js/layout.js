import { api } from './api.js';
import { ICONOS } from './iconos.js';
import { cerrarSesion, obtenerSesion, tienePermiso } from './sesion.js';
import { activarCamposEnteros, crudo, html, iniciales, render } from './ui.js';

/** Navegación: cada opción se muestra solo si el rol tiene el permiso. */
const NAV = [
  { id: 'mesas', etiqueta: 'Mesas', href: '/pages/mesas.html', permiso: 'mesas:ver' },
  { id: 'llevar', etiqueta: 'Para llevar', href: '/pages/para-llevar.html', permiso: 'pedidos:llevar' },
  { id: 'comandas', etiqueta: 'Comandas', href: '/pages/comandas.html', permiso: 'comandas:entregar' },
  { id: 'caja', etiqueta: 'Caja', href: '/pages/caja.html', permiso: 'caja:gestionar' },
  { id: 'inventario', etiqueta: 'Inventario', href: '/pages/inventario.html', permiso: 'inventario:gestionar' },
  { id: 'mermas', etiqueta: 'Mermas', href: '/pages/mermas.html', permiso: 'inventario:merma' },
  { id: 'reportes', etiqueta: 'Reportes', href: '/pages/reportes.html', permiso: 'reportes:ver' },
  { grupo: 'Administración' },
  { id: 'menu', etiqueta: 'Menú', href: '/pages/menu.html', permiso: 'menu:gestionar' },
  { id: 'usuarios', etiqueta: 'Trabajadores', href: '/pages/usuarios.html', permiso: 'usuarios:gestionar' },
];

function itemsVisibles(usuario) {
  const items = NAV.filter((n) => n.grupo || tienePermiso(usuario, n.permiso));
  // Quita encabezados de grupo que quedaron sin opciones debajo.
  return items.filter((n, i) => !n.grupo || (items[i + 1] && !items[i + 1].grupo));
}

/** Indicador "Caja abierta / cerrada" para quienes gestionan caja o cobran. */
export async function pintarEstadoCaja(usuario) {
  const pill = document.getElementById('caja-pill');
  if (!pill || !(tienePermiso(usuario, 'caja:gestionar') || tienePermiso(usuario, 'ventas:cobrar'))) return;
  try {
    const e = await api.get('/caja/estado');
    const texto = e.abierta ? `Caja abierta · ${e.caja.turno}` : 'Caja cerrada';
    const detalle = e.abierta ? `Caja abierta por ${e.caja.cajero}` : 'No hay caja abierta: no se puede cobrar';
    const href = tienePermiso(usuario, 'caja:gestionar') ? '/pages/caja.html' : null;
    render(
      pill,
      html`<${crudo(href ? 'a' : 'span')} class="caja-pill ${e.abierta ? 'caja-on' : 'caja-off'}" ${crudo(href ? `href="${href}"` : '')}
        role="status" title="${detalle}" aria-label="${detalle}"><span>${texto}</span></${crudo(href ? 'a' : 'span')}>`,
    );
  } catch {
    /* sin indicador si falla la consulta */
  }
}

const hora = () => new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });

/**
 * Monta cabecera + barra lateral y devuelve { usuario, contenido } donde `contenido` es el <main>.
 * Si se indica `permiso` y el rol no lo tiene, muestra un aviso de acceso denegado y devuelve null.
 */
export async function montarLayout({ activo, permiso, subtitulo = 'Sistema de punto de venta' } = {}) {
  const usuario = await obtenerSesion();
  activarCamposEnteros();
  const nav = itemsVisibles(usuario).map((n) =>
    n.grupo
      ? html`<div class="nav-grupo">${n.grupo}</div>`
      : html`<a class="nav-item ${n.id === activo ? 'activo' : ''}" href="${n.href}" aria-label="${n.etiqueta}" ${crudo(n.id === activo ? 'aria-current="page"' : '')}>
          ${crudo(ICONOS[n.id])}<span class="nav-label">${n.etiqueta}</span></a>`,
  );

  render(
    document.body,
    html`<div class="app">
      <header class="header">
        <div class="header-left">
          <img class="header-logo" src="/assets/logo.png" alt="Rey Mago">
          <div>
            <div class="header-titulo">Rey Mago</div>
            <div class="header-sub">${subtitulo}</div>
          </div>
        </div>
        <div class="header-right">
          <span id="caja-pill"></span>
          <div class="pill reloj">${crudo(ICONOS.reloj)}<span id="reloj">${hora()}</span></div>
          <a class="pill user-pill" href="/pages/perfil.html" title="Mi perfil" aria-label="Mi perfil: ${usuario.nombre}, ${usuario.rol}">
            <span class="avatar" aria-hidden="true">${iniciales(usuario.nombre)}</span>
            <span><span class="user-nombre">${usuario.nombre}</span><span class="user-rol">${usuario.rol}</span></span>
          </a>
          <button type="button" class="pill btn-salir" id="btn-salir" aria-label="Cerrar sesión">${crudo(ICONOS.salir)}<span>Salir</span></button>
        </div>
      </header>
      <div class="body">
        <nav class="sidebar" aria-label="Navegación principal">${nav}</nav>
        <main class="page" id="contenido"></main>
      </div>
    </div>`,
  );

  document.getElementById('btn-salir').addEventListener('click', cerrarSesion);
  pintarEstadoCaja(usuario);
  // Cada 30 s revisa si alguien abrió o cerró la caja desde otro dispositivo
  setInterval(() => document.visibilityState === 'visible' && pintarEstadoCaja(usuario), 30000);
  setInterval(() => {
    const r = document.getElementById('reloj');
    if (r) r.textContent = hora();
  }, 30000);

  window.addEventListener('caja:cambio', () => {
    if (document.visibilityState === 'visible') pintarEstadoCaja(usuario);
  });

  const contenido = document.getElementById('contenido');
  if (permiso && !tienePermiso(usuario, permiso)) {
    render(
      contenido,
      html`<div class="card construccion">
        <h1 class="page-titulo">Acceso no autorizado</h1>
        <p class="muted">Tu rol (${usuario.rol}) no tiene acceso a esta sección.</p>
      </div>`,
    );
    return null;
  }
  return { usuario, contenido };
}

/** Pantalla provisoria para módulos que se construyen en fases posteriores. */
export async function paginaEnConstruccion({ activo, permiso, titulo, fase }) {
  const ctx = await montarLayout({ activo, permiso });
  if (!ctx) return;
  render(
    ctx.contenido,
    html`<div class="page-head"><h1 class="page-titulo">${titulo}</h1></div>
      <div class="card construccion">
        ${crudo(ICONOS.herramienta)}
        <h2 class="titulo" style="margin:0">En construcción</h2>
        <p class="muted" style="margin:0">Este módulo se implementa en la ${fase} del plan.</p>
      </div>`,
  );
}
