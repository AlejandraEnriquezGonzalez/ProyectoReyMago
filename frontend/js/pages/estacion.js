import { montarLayout } from '../layout.js';
import { html, render } from '../ui.js';

/**
 * Pantalla de los roles Cocina y Barra. En esta etapa reciben las comandas impresas (RF-04, RF-13 adaptado);
 * cuando se instalen pantallas en esas áreas, aquí se mostrará su cola de comandas.
 */
const ctx = await montarLayout({});

if (ctx) {
  const { usuario, contenido } = ctx;
  const esEstacion = usuario.rol === 'Cocina' || usuario.rol === 'Barra';
  render(
    contenido,
    html`<div class="card construccion" style="max-width:640px;align-self:center">
      <img src="/assets/logo.png" alt="" style="width:88px;height:88px;border-radius:50%">
      <h1 class="page-titulo" style="margin:0">Hola, ${usuario.nombre}</h1>
      ${esEstacion
        ? html`<p style="margin:0;font-size:15px">Las comandas de <strong>${usuario.rol}</strong> se reciben <strong>impresas</strong> en la impresora del área, en orden de llegada.</p>
            <p class="muted" style="margin:0">Por ahora no necesitas usar el sistema. Cuando se instalen pantallas en ${usuario.rol}, aquí verás la cola de comandas para marcarlas a medida que las prepares.</p>
            <p class="muted" style="margin:0;font-size:12.5px">Si una comanda no salió impresa o salió mal, avisa a la sala o a Caja para que la reimpriman.</p>`
        : html`<p class="muted" style="margin:0">Esta pantalla es para los roles Cocina y Barra.</p>`}
      <a class="btn btn-secundario" href="/pages/perfil.html">Mi perfil y contraseña</a>
    </div>`,
  );
}
