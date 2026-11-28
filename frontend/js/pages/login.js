import { api } from '../api.js';
import { paginaInicio } from '../sesion.js';
import { conCarga, html, render } from '../ui.js';

/** Solo se permite volver a rutas internas (evita redirecciones a sitios externos). */
function destinoSeguro(usuario) {
  const volver = new URLSearchParams(location.search).get('volver');
  return volver && volver.startsWith('/pages/') && !volver.startsWith('/pages/login') ? volver : paginaInicio(usuario);
}

render(
  document.body,
  html`<div class="login">
    <section class="login-marca">
      <img src="/assets/logo.png" alt="Logo Rey Mago">
      <div>
        <h1>REY MAGO</h1>
        <p>Sistema de punto de venta</p>
      </div>
    </section>
    <section class="login-panel">
      <form class="login-form form" id="form-login" novalidate>
        <div>
          <h2 class="titulo" style="font-size:24px;margin:0">Iniciar sesión</h2>
          <p class="muted" style="margin:4px 0 0;font-size:13px">Ingresa tus credenciales para continuar</p>
        </div>
        <div class="campo">
          <label for="email">Correo electrónico</label>
          <input class="input" id="email" name="email" type="email" autocomplete="username" placeholder="tu.correo@reymago.cl" required>
        </div>
        <div class="campo">
          <label for="password">Contraseña</label>
          <input class="input" id="password" name="password" type="password" autocomplete="current-password" placeholder="••••••••" required>
        </div>
        <div class="alerta alerta-error oculto" id="error" role="alert"></div>
        <button class="btn btn-primario" type="submit">Ingresar</button>
      </form>
    </section>
  </div>`,
);

// Si ya hay una sesión activa, entrar directo.
api
  .get('/auth/me', { redirigirSiNoHaySesion: false })
  .then((u) => location.replace(destinoSeguro(u)))
  .catch(() => {});

const form = document.getElementById('form-login');
const error = document.getElementById('error');
document.getElementById('email').focus();

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  error.classList.add('oculto');
  const email = form.email.value.trim();
  const password = form.password.value;
  if (!email || !password) {
    error.textContent = 'Ingresa tu correo y tu contraseña.';
    error.classList.remove('oculto');
    return;
  }
  try {
    const usuario = await conCarga(form.querySelector('button'), () => api.post('/auth/login', { email, password }));
    location.replace(destinoSeguro(usuario));
  } catch (err) {
    error.textContent = err.message;
    error.classList.remove('oculto');
    form.password.value = '';
    form.password.focus();
  }
});
