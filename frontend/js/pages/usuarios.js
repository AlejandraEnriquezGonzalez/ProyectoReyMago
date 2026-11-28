import { api } from '../api.js';
import { ICONOS } from '../iconos.js';
import { montarLayout } from '../layout.js';
import {
  abrirModal,
  conCarga,
  confirmar,
  crudo,
  html,
  leerFormulario,
  mostrarErroresFormulario,
  refrescoAutomatico,
  render,
  toast,
} from '../ui.js';

/** RF-14: registro y gestión de trabajadores (solo Administrador). */
const ctx = await montarLayout({ activo: 'usuarios', permiso: 'usuarios:gestionar' });

if (ctx) {
  const { usuario: yo, contenido } = ctx;
  const roles = await api.get('/roles');
  const filtros = { q: '', rol: '', estado: '' };

  render(
    contenido,
    html`<div class="page-head">
        <div><h1 class="page-titulo">Trabajadores</h1><p class="page-sub">Registro de personal, roles y acceso al sistema</p></div>
        <button class="btn btn-dorado" id="btn-nuevo">${crudo(ICONOS.mas)} Nuevo trabajador</button>
      </div>
      <div class="card filtros">
        <div class="campo"><label for="f-q">Buscar</label><input class="input" id="f-q" type="search" placeholder="Nombre, RUT o correo"></div>
        <div class="campo"><label for="f-rol">Rol</label>
          <select class="input" id="f-rol"><option value="">Todos</option>${roles.map((r) => html`<option>${r}</option>`)}</select></div>
        <div class="campo"><label for="f-estado">Estado</label>
          <select class="input" id="f-estado"><option value="">Todos</option><option value="true">Activos</option><option value="false">Deshabilitados</option></select></div>
      </div>
      <div class="card" style="padding:6px 6px"><div class="tabla-wrap" id="tabla"></div></div>`,
  );

  const tabla = document.getElementById('tabla');

  async function cargar() {
    const params = new URLSearchParams(Object.entries(filtros).filter(([, v]) => v));
    const lista = await api.get(`/usuarios?${params}`);
    if (!lista.length) {
      render(tabla, html`<div class="vacio">No hay trabajadores que coincidan con el filtro.</div>`);
      return;
    }
    render(
      tabla,
      html`<table class="tabla">
        <thead><tr><th>Nombre</th><th>RUT</th><th>Correo</th><th>Rol</th><th>Estado</th><th><span class="sr-only">Acciones</span></th></tr></thead>
        <tbody>
          ${lista.map(
            (u) => html`<tr>
              <td><strong>${u.nombre}</strong>${u.idUsuario === yo.idUsuario ? html` <span class="muted">(tú)</span>` : ''}</td>
              <td class="nowrap">${u.rut}</td>
              <td>${u.email}</td>
              <td><span class="badge badge-rol">${u.rol}</span></td>
              <td><span class="badge ${u.estado ? 'badge-ok' : 'badge-off'}">${u.estado ? 'Activo' : 'Deshabilitado'}</span></td>
              <td><div class="acciones">
                <button class="btn btn-secundario btn-sm" data-accion="editar" data-id="${u.idUsuario}">Editar</button>
                <button class="btn btn-secundario btn-sm" data-accion="password" data-id="${u.idUsuario}">Contraseña</button>
                ${u.idUsuario === yo.idUsuario
                  ? ''
                  : html`<button class="btn btn-sm ${u.estado ? 'btn-peligro' : 'btn-primario'}" data-accion="estado" data-id="${u.idUsuario}">
                      ${u.estado ? 'Deshabilitar' : 'Habilitar'}</button>`}
              </div></td>
            </tr>`,
          )}
        </tbody>
      </table>`,
    );
    tabla.querySelectorAll('[data-accion]').forEach((b) => {
      const u = lista.find((x) => x.idUsuario === Number(b.dataset.id));
      b.addEventListener('click', () => ACCIONES[b.dataset.accion](u));
    });
  }

  const opcionesRol = (actual) => roles.map((r) => html`<option ${crudo(r === actual ? 'selected' : '')}>${r}</option>`);

  function formularioTrabajador(u) {
    const nuevo = !u;
    const { el, cerrar } = abrirModal(
      nuevo ? 'Nuevo trabajador' : 'Editar trabajador',
      html`<form class="form" novalidate>
        <div class="form-fila">
          <div class="campo"><label for="m-rut">RUT</label><input class="input" id="m-rut" name="rut" placeholder="12.345.678-9" value="${u?.rut ?? ''}"></div>
          <div class="campo"><label for="m-rol">Rol</label><select class="input" id="m-rol" name="rol">${opcionesRol(u?.rol ?? 'Garzón')}</select></div>
        </div>
        <div class="campo"><label for="m-nombre">Nombre completo</label><input class="input" id="m-nombre" name="nombre" maxlength="60" value="${u?.nombre ?? ''}"></div>
        <div class="campo"><label for="m-email">Correo electrónico</label><input class="input" id="m-email" name="email" type="email" maxlength="80" value="${u?.email ?? ''}"></div>
        ${nuevo
          ? html`<div class="campo"><label for="m-pass">Contraseña inicial</label><input class="input" id="m-pass" name="password" type="password" autocomplete="new-password">
              <span class="muted" style="font-size:12px">Mínimo 8 caracteres, con al menos una letra y un número.</span></div>
              <label class="check"><input type="checkbox" name="estado" checked> Cuenta activa</label>`
          : ''}
        <div class="alerta alerta-error oculto form-error" role="alert"></div>
        <div class="modal-acciones">
          <button type="button" class="btn btn-secundario" data-cancelar>Cancelar</button>
          <button type="submit" class="btn btn-primario">${nuevo ? 'Registrar' : 'Guardar cambios'}</button>
        </div>
      </form>`,
    );
    const form = el.querySelector('form');
    el.querySelector('[data-cancelar]').addEventListener('click', cerrar);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const datos = leerFormulario(form);
      try {
        await conCarga(form.querySelector('[type=submit]'), () =>
          nuevo ? api.post('/usuarios', datos) : api.put(`/usuarios/${u.idUsuario}`, datos),
        );
        cerrar();
        toast(nuevo ? 'Trabajador registrado' : 'Cambios guardados');
        cargar();
      } catch (err) {
        mostrarErroresFormulario(form, err);
      }
    });
  }

  const ACCIONES = {
    editar: (u) => formularioTrabajador(u),

    async estado(u) {
      const deshabilitar = u.estado;
      const ok = await confirmar(
        deshabilitar ? 'Deshabilitar cuenta' : 'Habilitar cuenta',
        deshabilitar
          ? `${u.nombre} no podrá iniciar sesión. Su historial de operaciones se conserva.`
          : `${u.nombre} podrá volver a iniciar sesión.`,
        deshabilitar ? 'Deshabilitar' : 'Habilitar',
        deshabilitar,
      );
      if (!ok) return;
      try {
        await api.patch(`/usuarios/${u.idUsuario}/estado`, { estado: !u.estado });
        toast(deshabilitar ? 'Cuenta deshabilitada' : 'Cuenta habilitada');
        cargar();
      } catch (err) {
        toast(err.message, 'error');
      }
    },

    password(u) {
      const { el, cerrar } = abrirModal(
        'Restablecer contraseña',
        html`<form class="form" novalidate>
          <p class="muted" style="margin:0">Asigna una nueva contraseña a <strong>${u.nombre}</strong> y entrégasela personalmente.</p>
          <div class="campo"><label for="m-np">Nueva contraseña</label><input class="input" id="m-np" name="password" type="password" autocomplete="new-password"></div>
          <div class="alerta alerta-error oculto form-error" role="alert"></div>
          <div class="modal-acciones">
            <button type="button" class="btn btn-secundario" data-cancelar>Cancelar</button>
            <button type="submit" class="btn btn-primario">Restablecer</button>
          </div>
        </form>`,
      );
      const form = el.querySelector('form');
      el.querySelector('[data-cancelar]').addEventListener('click', cerrar);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await conCarga(form.querySelector('[type=submit]'), () =>
            api.put(`/usuarios/${u.idUsuario}/password`, leerFormulario(form)),
          );
          cerrar();
          toast('Contraseña restablecida');
        } catch (err) {
          mostrarErroresFormulario(form, err);
        }
      });
    },
  };

  document.getElementById('btn-nuevo').addEventListener('click', () => formularioTrabajador(null));
  let espera;
  document.getElementById('f-q').addEventListener('input', (e) => {
    clearTimeout(espera);
    espera = setTimeout(() => {
      filtros.q = e.target.value.trim();
      cargar();
    }, 250);
  });
  document.getElementById('f-rol').addEventListener('change', (e) => ((filtros.rol = e.target.value), cargar()));
  document.getElementById('f-estado').addEventListener('change', (e) => ((filtros.estado = e.target.value), cargar()));
  cargar();
  refrescoAutomatico(cargar, 30000);
}
