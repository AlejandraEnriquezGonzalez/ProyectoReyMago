import { abrirModal, clp, conCarga, html, mostrarErroresFormulario, render } from './ui.js';

const METODOS = ['Efectivo', 'Débito', 'Crédito'];

/**
 * Modal de cobro (RF-06): propina 0% / 10% / monto libre y uno o más pagos (pago mixto).
 * `enviar({ propina, pagos })` hace la llamada a la API y devuelve su respuesta.
 */
export function abrirCobro({ titulo, consumo, neto, iva, propinaInicialPct = 10, enviar }) {
  return new Promise((resolve) => {
    let propina = Math.round((consumo * propinaInicialPct) / 100);
    let modoPropina = propinaInicialPct === 0 ? '0' : '10';
    let pagos = [{ metodoPago: 'Efectivo', monto: consumo + propina }];
    let pagosTocados = false;

    const { el, cerrar } = abrirModal(
      titulo,
      html`<form class="form" novalidate>
        <div class="totales">
          <span class="muted">Subtotal neto</span><span class="num">${clp(neto)}</span>
          <span class="muted">IVA (19%)</span><span class="num">${clp(iva)}</span>
          <span><strong>Consumo</strong></span><strong class="num">${clp(consumo)}</strong>
        </div>
        <div class="campo">
          <span class="label">Propina</span>
          <div class="tabs" role="group" aria-label="Propina">
            <button type="button" class="tab" data-prop="0">Sin propina</button>
            <button type="button" class="tab" data-prop="10">10% (${clp(Math.round(consumo * 0.1))})</button>
            <button type="button" class="tab" data-prop="otra">Otro monto</button>
          </div>
          <input class="input oculto" name="propina" type="number" min="0" step="1" inputmode="numeric" aria-label="Monto de propina" placeholder="Monto de propina">
        </div>
        <div class="mesa-fila"><span class="label">Total a pagar</span><span class="total num" id="total-pagar" style="font-size:22px;font-weight:800;color:var(--navy)"></span></div>
        <div class="campo">
          <span class="label">Pagos</span>
          <div id="pagos" style="display:flex;flex-direction:column;gap:8px"></div>
          <input type="hidden" name="pagos">
          <button type="button" class="btn-link" id="agregar-pago" style="align-self:flex-start;color:var(--navy)">+ Agregar otro medio de pago (pago mixto)</button>
        </div>
        <div id="vuelto" class="alerta alerta-ok oculto"></div>
        <div class="alerta alerta-error oculto form-error" role="alert"></div>
        <div class="modal-acciones">
          <button type="button" class="btn btn-secundario" data-cancelar>Cancelar</button>
          <button type="submit" class="btn btn-primario" id="confirmar">Confirmar pago</button>
        </div>
      </form>`,
    );
    const form = el.querySelector('form');
    const inputPropina = form.querySelector('[name=propina]');
    const total = () => consumo + propina;

    function ajustarPagoUnico() {
      if (!pagosTocados && pagos.length === 1) pagos[0].monto = total();
    }

    function pintar() {
      form.querySelectorAll('[data-prop]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.prop === modoPropina)));
      inputPropina.classList.toggle('oculto', modoPropina !== 'otra');
      el.querySelector('#total-pagar').textContent = clp(total());
      const cont = el.querySelector('#pagos');
      render(
        cont,
        html`${pagos.map(
          (p, i) => html`<div class="form-fila" style="align-items:flex-end">
            <div class="campo" style="flex:1 1 140px"><select class="input" data-metodo="${i}" aria-label="Medio de pago ${i + 1}">
              ${METODOS.map((mt) => html`<option ${mt === p.metodoPago ? html`selected` : ''}>${mt}</option>`)}</select></div>
            <div class="campo" style="flex:1 1 140px"><input class="input" data-monto="${i}" type="number" min="1" step="1" inputmode="numeric" value="${p.monto}" aria-label="Monto pago ${i + 1}"></div>
            ${pagos.length > 1 ? html`<button type="button" class="btn-link" data-quitar="${i}" aria-label="Quitar pago ${i + 1}">Quitar</button>` : ''}
          </div>`,
        )}
        ${pagos.length === 1 && pagos[0].metodoPago === 'Efectivo'
          ? html`<div class="campo"><label for="recibido">Efectivo recibido (para calcular el vuelto)</label>
              <input class="input" id="recibido" type="number" min="0" step="1" inputmode="numeric" placeholder="${total()}"></div>`
          : ''}`,
      );
      cont.querySelectorAll('[data-metodo]').forEach((s) =>
        s.addEventListener('change', () => {
          pagos[s.dataset.metodo].metodoPago = s.value;
          pintar();
        }),
      );
      cont.querySelectorAll('[data-monto]').forEach((inp) =>
        inp.addEventListener('input', () => {
          pagos[inp.dataset.monto].monto = Number(inp.value) || 0;
          pagosTocados = true;
          revisarSuma();
        }),
      );
      cont.querySelectorAll('[data-quitar]').forEach((b) =>
        b.addEventListener('click', () => {
          pagos.splice(Number(b.dataset.quitar), 1);
          pintar();
        }),
      );
      cont.querySelector('#recibido')?.addEventListener('input', (e) => {
        const recibido = Number(e.target.value) || 0;
        const v = el.querySelector('#vuelto');
        v.classList.toggle('oculto', recibido <= 0);
        v.className = `alerta ${recibido >= total() ? 'alerta-ok' : 'alerta-error'}${recibido <= 0 ? ' oculto' : ''}`;
        v.textContent = recibido >= total() ? `Vuelto: ${clp(recibido - total())}` : `Faltan ${clp(total() - recibido)}`;
      });
      revisarSuma();
    }

    function revisarSuma() {
      const suma = pagos.reduce((s, p) => s + p.monto, 0);
      const btn = el.querySelector('#confirmar');
      const err = form.querySelector('.form-error');
      if (suma !== total()) {
        err.textContent = `Los pagos suman ${clp(suma)}; deben sumar ${clp(total())} (${suma < total() ? 'faltan' : 'sobran'} ${clp(Math.abs(total() - suma))}).`;
        err.classList.remove('oculto');
        btn.disabled = true;
      } else {
        err.classList.add('oculto');
        btn.disabled = false;
      }
    }

    form.querySelectorAll('[data-prop]').forEach((b) =>
      b.addEventListener('click', () => {
        modoPropina = b.dataset.prop;
        if (modoPropina === '0') propina = 0;
        else if (modoPropina === '10') propina = Math.round(consumo * 0.1);
        else {
          inputPropina.value = propina;
          setTimeout(() => inputPropina.focus());
        }
        ajustarPagoUnico();
        pintar();
      }),
    );
    inputPropina.addEventListener('input', () => {
      propina = Math.max(0, Math.floor(Number(inputPropina.value) || 0));
      ajustarPagoUnico();
      el.querySelector('#total-pagar').textContent = clp(total());
      const m = el.querySelector('[data-monto="0"]');
      if (m && pagos.length === 1 && !pagosTocados) m.value = total();
      revisarSuma();
    });
    el.querySelector('#agregar-pago').addEventListener('click', () => {
      const suma = pagos.reduce((s, p) => s + p.monto, 0);
      pagos.push({ metodoPago: 'Débito', monto: Math.max(total() - suma, 0) || 1 });
      pagosTocados = true;
      pintar();
    });
    el.querySelector('[data-cancelar]').addEventListener('click', () => (cerrar(), resolve(null)));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const r = await conCarga(el.querySelector('#confirmar'), () => enviar({ propina, pagos: pagos.map((p) => ({ ...p })) }));
        cerrar();
        resolve(r);
      } catch (err) {
        mostrarErroresFormulario(form, err);
      }
    });
    pintar();
  });
}
