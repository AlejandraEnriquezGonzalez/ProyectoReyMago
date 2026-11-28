// Arma el contenido del ticket (comanda, anulación o reimpresión) como líneas con formato.

/** Divide un texto en líneas de máximo `ancho` caracteres, sin cortar palabras si es posible. */
export function envolver(texto, ancho) {
  const lineas = [];
  for (const parrafo of String(texto).split('\n')) {
    const inicio = lineas.length;
    let actual = '';
    for (const palabra of parrafo.split(/\s+/).filter(Boolean)) {
      if (palabra.length > ancho) {
        if (actual) lineas.push(actual);
        for (let i = 0; i < palabra.length; i += ancho) lineas.push(palabra.slice(i, i + ancho));
        actual = '';
        continue;
      }
      if (!actual) actual = palabra;
      else if (actual.length + 1 + palabra.length <= ancho) actual += ` ${palabra}`;
      else {
        lineas.push(actual);
        actual = palabra;
      }
    }
    if (actual || lineas.length === inicio) lineas.push(actual);
  }
  return lineas;
}

export function formatearFecha(iso, zonaHoraria = 'America/Santiago') {
  const f = new Intl.DateTimeFormat('es-CL', {
    timeZone: zonaHoraria, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date(iso));
  const p = Object.fromEntries(f.map((x) => [x.type, x.value]));
  return `${p.day}-${p.month}-${p.year} ${p.hour}:${p.minute}`;
}

/**
 * @param {object} c contenido del trabajo (ver backend: ContenidoTicket)
 * @param {{ ancho?: number, zonaHoraria?: string }} opciones
 * @returns {{ texto: string, alinear?: string, negrita?: boolean, tamano?: string }[]}
 */
export function armarTicket(c, { ancho = 48, zonaHoraria = 'America/Santiago' } = {}) {
  if (c.tipo === 'Comprobante') return armarComprobante(c, { ancho, zonaHoraria });
  const mitad = Math.floor(ancho / 2); // los textos de doble ancho ocupan el doble
  const sep = (ch = '-') => ({ texto: ch.repeat(ancho) });
  const l = [];

  l.push({ texto: String(c.destino).toUpperCase(), alinear: 'centro', negrita: true, tamano: 'doble' });
  if (c.tipo === 'Anulación') l.push({ texto: '*** ANULACIÓN ***', alinear: 'centro', negrita: true, tamano: 'doble' });
  if (c.reimpresion) l.push({ texto: '*** REIMPRESIÓN ***', alinear: 'centro', negrita: true, tamano: 'alto' });
  l.push(sep('='));

  const origen = c.mesa ? `MESA ${c.mesa}` : 'PARA LLEVAR';
  for (const t of envolver(`${origen} · #${c.numeroPedido}`, mitad)) l.push({ texto: t, negrita: true, tamano: 'doble' });
  l.push({ texto: `${c.vinculadoCaja ? 'Caja' : 'Garzón'}: ${c.responsable}` });
  l.push({ texto: formatearFecha(c.fechaHora, zonaHoraria) });
  l.push(sep());

  for (const it of c.items ?? []) {
    const cant = `${it.cantidad} x `;
    const [primera, ...resto] = envolver(it.producto, ancho - cant.length);
    l.push({ texto: cant + primera, negrita: true, tamano: 'alto' });
    for (const r of resto) l.push({ texto: ' '.repeat(cant.length) + r, negrita: true, tamano: 'alto' });
  }
  l.push(sep());

  if (c.observacion) for (const t of envolver(`NOTA: ${c.observacion}`, ancho)) l.push({ texto: t, negrita: true });
  if (c.motivo) for (const t of envolver(`MOTIVO: ${c.motivo}`, ancho)) l.push({ texto: t });
  return l;
}

const clp = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');

/** Texto a la izquierda y monto a la derecha en una línea del ancho indicado. */
export function fila(izquierda, derecha, ancho) {
  const espacio = ancho - derecha.length - 1;
  const izq = izquierda.length > espacio ? izquierda.slice(0, espacio) : izquierda;
  return izq + ' '.repeat(Math.max(1, ancho - izq.length - derecha.length)) + derecha;
}

/** Comprobante interno de venta (RF-07): no tiene validez tributaria. */
export function armarComprobante(c, { ancho = 48, zonaHoraria = 'America/Santiago' } = {}) {
  const sep = (ch = '-') => ({ texto: ch.repeat(ancho) });
  const l = [];
  l.push({ texto: 'REY MAGO', alinear: 'centro', negrita: true, tamano: 'doble' });
  l.push({ texto: 'COMPROBANTE INTERNO DE VENTA', alinear: 'centro', negrita: true });
  l.push({ texto: 'Sin validez tributaria', alinear: 'centro' });
  if (c.reimpresion) l.push({ texto: '*** COPIA ***', alinear: 'centro', negrita: true, tamano: 'alto' });
  l.push(sep('='));
  l.push({ texto: fila(`Venta N° ${c.idVenta}`, formatearFecha(c.fechaHora, zonaHoraria), ancho) });
  l.push({ texto: `${c.mesa ? `Mesa ${c.mesa}` : 'Para llevar'} · Pedido #${c.numeroPedido}` });
  l.push({ texto: `Atendió: ${c.vinculadoCaja ? 'Caja' : c.responsable}` });
  l.push(sep());
  for (const it of c.items ?? []) {
    const monto = clp(it.subtotal);
    const [primera, ...resto] = envolver(`${it.cantidad} x ${it.producto}`, ancho - monto.length - 1);
    l.push({ texto: fila(primera, monto, ancho) });
    for (const r of resto) l.push({ texto: `    ${r}` });
    if (it.cantidad > 1) l.push({ texto: `    ${clp(it.precioUnitario)} c/u` });
  }
  l.push(sep());
  l.push({ texto: fila('Subtotal neto', clp(c.neto), ancho) });
  l.push({ texto: fila('IVA (19%)', clp(c.iva), ancho) });
  l.push({ texto: fila('TOTAL', clp(c.total), ancho), negrita: true });
  if (c.propina) l.push({ texto: fila('Propina', clp(c.propina), ancho) });
  l.push({ texto: fila('TOTAL PAGADO', clp(c.totalPagado), ancho), negrita: true, tamano: 'alto' });
  l.push(sep());
  for (const p of c.pagos ?? []) l.push({ texto: fila(p.metodoPago, clp(p.monto), ancho) });
  l.push({ texto: '' });
  l.push({ texto: '¡Gracias por su visita!', alinear: 'centro' });
  return l;
}

/** Versión en texto plano (modo archivo y registros). */
export const aTexto = (lineas) => lineas.map((l) => l.texto).join('\n') + '\n';
