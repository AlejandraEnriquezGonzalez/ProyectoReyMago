import { api } from '../api.js';
import { montarLayout } from '../layout.js';
import { conCarga, html, leerFormulario, limpiarErroresFormulario, mostrarErroresFormulario, render, toast } from '../ui.js';

const ctx = await montarLayout({});
const { usuario, contenido } = ctx;

render(
  contenido,
  html`<div class="page-head">
      <div><h1 class="page-titulo">Mi perfil</h1><p class="page-sub">Tus datos y tu contraseña</p></div>
    </div>
    <div class="card" style="max-width:600px">
      <dl style="display:grid;grid-template-columns:auto 1fr;gap:8px 18px;margin:0;font-size:13.5px">
        <dt class="label">Nombre</dt><dd style="margin:0">${usuario.nombre}</dd>
        <dt class="label">RUT</dt><dd style="margin:0">${usuario.rut}</dd>
        <dt class="label">Correo</dt><dd style="margin:0">${usuario.email}</dd>
        <dt class="label">Rol</dt><dd style="margin:0"><span class="badge badge-rol">${usuario.rol}</span></dd>
      </dl>
    </div>
    <form class="card form" id="form-password" style="max-width:600px" novalidate>
      <h2 class="titulo" style="margin:0;font-size:18px">Cambiar contraseña</h2>
      <div class="campo">
        <label for="passwordActual">Contraseña actual</label>
        <input class="input" id="passwordActual" name="passwordActual" type="password" autocomplete="current-password">
      </div>
      <div class="form-fila">
        <div class="campo">
          <label for="passwordNueva">Nueva contraseña</label>
          <input class="input" id="passwordNueva" name="passwordNueva" type="password" autocomplete="new-password">
        </div>
        <div class="campo">
          <label for="confirmacion">Repite la nueva contraseña</label>
          <input class="input" id="confirmacion" name="confirmacion" type="password" autocomplete="new-password">
        </div>
      </div>
      <p class="muted" style="margin:0;font-size:12px">Mínimo 8 caracteres, con al menos una letra y un número.</p>
      <div class="alerta alerta-error oculto form-error" role="alert"></div>
      <div><button class="btn btn-primario" type="submit">Guardar contraseña</button></div>
    </form>`,
);

const form = document.getElementById('form-password');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  limpiarErroresFormulario(form);
  const { passwordActual, passwordNueva, confirmacion } = leerFormulario(form);
  if (passwordNueva !== confirmacion) {
    mostrarErroresFormulario(form, { status: 400, detalles: { confirmacion: ['Las contraseñas no coinciden'] } });
    return;
  }
  try {
    await conCarga(form.querySelector('button'), () => api.put('/auth/password', { passwordActual, passwordNueva }));
    form.reset();
    toast('Contraseña actualizada');
  } catch (err) {
    mostrarErroresFormulario(form, err);
  }
});
