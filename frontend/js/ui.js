// Utilidades de interfaz: escape de HTML, formatos, toasts, modales y errores de formulario.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** Marca un fragmento como HTML ya seguro (no se escapa). */
export const crudo = (html) => ({ __crudo: String(html) });

/**
 * Plantilla que escapa automáticamente los valores interpolados (evita XSS).
 * Uso: html`<b>${nombre}</b>`. Para incrustar HTML confiable usar crudo(...) o arreglos de html``.
 */
export function html(partes, ...valores) {
  const conv = (v) =>
    Array.isArray(v) ? v.map(conv).join('') : v && typeof v === 'object' && '__crudo' in v ? v.__crudo : esc(v);
  return crudo(partes.reduce((acc, p, i) => acc + p + (i < valores.length ? conv(valores[i]) : ''), ''));
}

export function render(elemento, plantilla) {
  elemento.innerHTML = plantilla.__crudo ?? esc(plantilla);
}

/** Formato de pesos chilenos: 12500 → $12.500 */
export const clp = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');

export const iniciales = (nombre) =>
  String(nombre)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

let toastTimer;
export function toast(mensaje, tipo = 'ok') {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const el = document.createElement('div');
  el.className = `toast toast-${tipo}`;
  el.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
  render(el, html`<div class="toast-cuerpo">${mensaje}</div><button type="button" class="toast-x" aria-label="Cerrar aviso">×</button>`);
  el.querySelector('.toast-x').addEventListener('click', () => el.remove());
  document.body.append(el);
  toastTimer = setTimeout(() => el.remove(), tipo === 'error' ? 7000 : 4000);
}

/**
 * Abre un modal. `contenido` es un html``; devuelve { el, cerrar }.
 * Se cierra con Escape, con el fondo o llamando a cerrar(). `alCerrar` avisa en cualquiera de los casos.
 */
export function abrirModal(titulo, contenido, alCerrar) {
  const fondo = document.createElement('div');
  fondo.className = 'modal-fondo';
  render(
    fondo,
    html`<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-titulo">
      <h2 class="modal-titulo" id="modal-titulo">${titulo}</h2>
      ${contenido}
    </div>`,
  );
  const cerrar = () => {
    fondo.remove();
    document.removeEventListener('keydown', onKey);
    alCerrar?.();
  };
  // Con un modal encima de otro (la alerta sobre un formulario), Escape cierra solo el de arriba.
  const onKey = (e) => e.key === 'Escape' && [...document.querySelectorAll('.modal-fondo')].at(-1) === fondo && cerrar();
  document.addEventListener('keydown', onKey);
  fondo.addEventListener('mousedown', (e) => e.target === fondo && cerrar());
  document.body.append(fondo);
  fondo.querySelector('input, select, textarea, button')?.focus();
  return { el: fondo, cerrar };
}

/** Pregunta de confirmación. Resuelve true/false. */
export function confirmar(titulo, mensaje, textoAceptar = 'Confirmar', peligro = false) {
  return new Promise((resolve) => {
    const { el, cerrar } = abrirModal(
      titulo,
      html`<p>${mensaje}</p>
        <div class="modal-acciones">
          <button type="button" class="btn btn-secundario" data-r="no">Cancelar</button>
          <button type="button" class="btn ${peligro ? 'btn-peligro' : 'btn-primario'}" data-r="si">${textoAceptar}</button>
        </div>`,
      () => resolve(false), // cerrar con Escape o con el fondo equivale a cancelar
    );
    el.querySelectorAll('[data-r]').forEach((b) =>
      b.addEventListener('click', () => {
        resolve(b.dataset.r === 'si');
        cerrar();
      }),
    );
  });
}

/**
 * Ejecuta `enviar({})`. Si la API avisa que el precio de venta no supera el costo de compra, muestra la
 * alerta y, si se acepta, repite el envío confirmado. Devuelve false si la persona prefiere corregir.
 */
export async function enviarConAlertaDeCosto(enviar) {
  try {
    await enviar({});
  } catch (err) {
    if (err.detalles?.codigo !== 'PRECIO_BAJO_COSTO') throw err;
    const aceptar = await confirmar('⚠️ Precio por debajo del costo', err.message, 'Guardar de todas formas', true);
    if (!aceptar) return false;
    await enviar({ confirmarPrecioBajoCosto: true });
  }
  return true;
}

/** Muestra los errores por campo que devuelve la API (details) bajo cada input [name]. */
export function mostrarErroresFormulario(form, error) {
  limpiarErroresFormulario(form);
  const detalles = error?.detalles ?? {};
  let alguno = false;
  for (const [campo, mensajes] of Object.entries(detalles)) {
    const input = form.querySelector(`[name="${campo}"]`);
    if (!input) continue;
    alguno = true;
    input.classList.add('invalido');
    input.setAttribute('aria-invalid', 'true');
    const msg = document.createElement('div');
    msg.className = 'campo-error';
    msg.textContent = Array.isArray(mensajes) ? mensajes[0] : String(mensajes);
    input.closest('.campo')?.append(msg);
  }
  const general = form.querySelector('.form-error');
  if (general && !alguno) {
    general.textContent = error?.message ?? 'Ocurrió un error';
    general.classList.remove('oculto');
  }
}

export function limpiarErroresFormulario(form) {
  form.querySelectorAll('.campo-error').forEach((e) => e.remove());
  form.querySelectorAll('.invalido').forEach((e) => {
    e.classList.remove('invalido');
    e.removeAttribute('aria-invalid');
  });
  form.querySelector('.form-error')?.classList.add('oculto');
}

/** Lee un formulario como objeto. Los checkbox se leen como booleanos. */
export function leerFormulario(form) {
  const datos = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    datos[el.name] = el.type === 'checkbox' ? el.checked : el.value;
  }
  return datos;
}

/** Deshabilita el botón mientras corre una acción asíncrona. */
export async function conCarga(boton, accion) {
  const texto = boton.textContent;
  boton.disabled = true;
  boton.textContent = 'Procesando…';
  try {
    return await accion();
  } finally {
    boton.disabled = false;
    boton.textContent = texto;
  }
}

/** Minutos transcurridos desde una fecha, en texto corto: "5 min", "1 h 20 min". */
export function transcurrido(fecha) {
  const min = Math.max(0, Math.floor((Date.now() - new Date(fecha).getTime()) / 60000));
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${min % 60} min`;
}

export const hora = (fecha) => new Date(fecha).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });

/** Lee/guarda JSON en sessionStorage sin fallar si el navegador lo bloquea. */
export const almacen = {
  leer(clave, porDefecto) {
    try {
      const v = sessionStorage.getItem(clave);
      return v ? JSON.parse(v) : porDefecto;
    } catch {
      return porDefecto;
    }
  },
  guardar(clave, valor) {
    try {
      sessionStorage.setItem(clave, JSON.stringify(valor));
    } catch {
      /* sin almacenamiento disponible: se ignora */
    }
  },
  borrar(clave) {
    try {
      sessionStorage.removeItem(clave);
    } catch {
      /* se ignora */
    }
  },
};

/** Texto en minúsculas y sin tildes, para comparar en buscadores. */
export const normalizar = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

/**
 * Combo con buscador dentro de `contenedor` (un elemento vacío).
 * `opciones`: [{ valor, nombre, detalle }]. Al enfocar muestra todas; al escribir filtra sin distinguir tildes ni mayúsculas.
 * Llama a alElegir(valor) al elegir una opción y alElegir(null) si el texto se borra o deja de coincidir.
 * Devuelve { input, limpiar(), setOpciones(nuevas) }.
 */
export function comboBuscador(contenedor, { id, opciones = [], placeholder = 'Escribe para buscar…', alElegir = () => {} }) {
  const idLista = `${id}-lista`;
  contenedor.classList.add('buscador', 'combo');
  render(
    contenedor,
    html`<input class="input" id="${id}" type="text" autocomplete="off" placeholder="${placeholder}"
        role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${idLista}">
      <div class="buscador-lista oculto" id="${idLista}" role="listbox"></div>`,
  );
  const input = contenedor.querySelector('input');
  const lista = contenedor.querySelector('[role=listbox]');
  let coincidencias = [];
  let marcado = 0;
  let elegido = null;

  const fijar = (valor) => {
    if (valor === elegido) return;
    elegido = valor;
    alElegir(valor);
  };
  const cerrar = () => {
    lista.classList.add('oculto');
    input.setAttribute('aria-expanded', 'false');
  };
  const marcar = () =>
    lista.querySelectorAll('[data-i]').forEach((b) => {
      const activo = Number(b.dataset.i) === marcado;
      b.setAttribute('aria-selected', String(activo));
      if (activo) b.scrollIntoView({ block: 'nearest' });
    });
  function elegir(op) {
    input.value = op.nombre;
    cerrar();
    fijar(op.valor);
  }
  function pintarLista() {
    const t = normalizar(input.value);
    // Si el texto es exactamente el de la opción elegida, se muestran todas para poder cambiarla.
    const actual = opciones.find((o) => o.valor === elegido);
    const filtro = actual && normalizar(actual.nombre) === t ? '' : t;
    coincidencias = opciones.filter((o) => !filtro || normalizar(o.nombre).includes(filtro));
    marcado = Math.max(0, coincidencias.findIndex((o) => o.valor === elegido));
    render(
      lista,
      coincidencias.length
        ? html`${coincidencias.map(
            (o, i) => html`<button type="button" class="buscador-item" role="option" tabindex="-1" data-i="${i}" aria-selected="${String(i === marcado)}">${o.nombre}<span>${o.detalle ?? ''}</span></button>`,
          )}`
        : html`<div class="vacio" style="padding:12px">Sin coincidencias</div>`,
    );
    lista.classList.remove('oculto');
    input.setAttribute('aria-expanded', 'true');
    lista.querySelectorAll('[data-i]').forEach((b) =>
      b.addEventListener('mousedown', (e) => (e.preventDefault(), elegir(coincidencias[Number(b.dataset.i)]))),
    );
    if (coincidencias.length) marcar();
  }

  input.addEventListener('focus', pintarLista);
  input.addEventListener('click', () => lista.classList.contains('oculto') && pintarLista());
  input.addEventListener('input', () => {
    const t = normalizar(input.value);
    const exacta = t ? opciones.find((o) => normalizar(o.nombre) === t) : null;
    fijar(exacta ? exacta.valor : null);
    pintarLista();
  });
  input.addEventListener('blur', () => setTimeout(cerrar, 150));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!lista.classList.contains('oculto')) {
        e.stopPropagation();
        cerrar();
      }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (lista.classList.contains('oculto')) return pintarLista();
      if (!coincidencias.length) return;
      marcado = (marcado + (e.key === 'ArrowDown' ? 1 : -1) + coincidencias.length) % coincidencias.length;
      marcar();
    } else if (e.key === 'Enter' && !lista.classList.contains('oculto')) {
      e.preventDefault();
      if (coincidencias.length) elegir(coincidencias[marcado]);
    }
  });

  return {
    input,
    limpiar() {
      input.value = '';
      cerrar();
      fijar(null);
    },
    setOpciones(nuevas) {
      opciones = nuevas;
    },
  };
}

let camposEnterosActivos = false;
const soloDigitos = (t) => String(t ?? '').replace(/\D/g, '');

/**
 * Hace que todos los input[type=number] acepten solo dígitos (montos CLP y cantidades son enteros, RNF-01).
 * Usa delegación en document, así cubre también los modales creados después. Se registra una sola vez.
 */
export function activarCamposEnteros() {
  if (camposEnterosActivos) return;
  camposEnterosActivos = true;
  const esNumero = (el) => el instanceof HTMLInputElement && el.type === 'number';

  document.addEventListener('keydown', (e) => {
    if (!esNumero(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    // Las teclas con nombre (flechas, Backspace, Delete, Tab, Enter…) tienen e.key de más de un carácter.
    if (e.key.length === 1 && !/\d/.test(e.key)) e.preventDefault();
  });
  const insertar = (e, texto) => {
    if (!esNumero(e.target)) return;
    e.preventDefault();
    const digitos = soloDigitos(texto);
    if (!digitos) return;
    // En type=number no hay selección accesible: el texto pegado reemplaza el valor.
    e.target.value = digitos;
    e.target.dispatchEvent(new Event('input', { bubbles: true }));
  };
  document.addEventListener('paste', (e) => insertar(e, e.clipboardData?.getData('text')));
  document.addEventListener('drop', (e) => insertar(e, e.dataTransfer?.getData('text')));
  document.addEventListener('input', (e) => {
    if (!esNumero(e.target)) return;
    const v = e.target.value;
    if (v && /\D/.test(v)) e.target.value = soloDigitos(v);
  });
}

/**
 * Vuelve a cargar datos cada `ms` milisegundos mientras la pestaña está visible.
 * Se pausa si hay una ventana emergente abierta o si el usuario está escribiendo en un campo,
 * para no borrar lo que está ingresando. Si falla (sin conexión), se reintenta en el siguiente ciclo.
 */
export function refrescoAutomatico(fn, ms) {
  let enCurso = false;
  return setInterval(async () => {
    if (enCurso || document.visibilityState !== 'visible' || document.querySelector('.modal-fondo')) return;
    const activo = document.activeElement;
    if (activo && activo.matches && activo.matches('input, textarea, select')) return;
    enCurso = true;
    try {
      await fn();
    } catch {
      /* sin conexión: se reintenta en el siguiente ciclo */
    } finally {
      enCurso = false;
    }
  }, ms);
}

/** Vuelve a pintar una vista conservando lo que el usuario dejó en sus filtros y campos (los que tienen id). */
export async function conservarCampos(cont, pintarDeNuevo) {
  const valores = [...cont.querySelectorAll('input[id], select[id], textarea[id]')].map((e) => [
    e.id,
    e.type === 'checkbox' ? e.checked : e.value,
  ]);
  await pintarDeNuevo();
  for (const [id, valor] of valores) {
    const e = cont.querySelector(`#${CSS.escape(id)}`);
    if (!e) continue;
    if (e.type === 'checkbox') {
      if (e.checked !== valor) {
        e.checked = valor;
        e.dispatchEvent(new Event('change', { bubbles: true }));
      }
    } else if (e.value !== valor) {
      e.value = valor;
      e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    }
  }
}
