// Generación de comandos ESC/POS (estándar de impresoras térmicas Epson, Bixolon, Xprinter, etc.).

const ESC = 0x1b;
const GS = 0x1d;

/** Página de códigos PC850 (multilingüe latino): incluye acentos, ñ, ¿ y ¡. */
const PC850 = {
  á: 0xa0, é: 0x82, í: 0xa1, ó: 0xa2, ú: 0xa3, ñ: 0xa4, Ñ: 0xa5, ü: 0x81, Ü: 0x9a,
  Á: 0xb5, É: 0x90, Í: 0xd6, Ó: 0xe0, Ú: 0xe9, '¿': 0xa8, '¡': 0xad, '°': 0xf8, '·': 0xfa,
};

/** Convierte texto a bytes PC850; los caracteres no soportados pierden la tilde o pasan a '?'. */
export function codificar(texto) {
  const bytes = [];
  for (const ch of String(texto)) {
    const code = ch.codePointAt(0);
    if (code >= 0x20 && code < 0x7f) bytes.push(code);
    else if (PC850[ch] !== undefined) bytes.push(PC850[ch]);
    else if (ch === '\n') bytes.push(0x0a);
    else {
      const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
      bytes.push(base.length === 1 && base.codePointAt(0) < 0x7f ? base.codePointAt(0) : 0x3f);
    }
  }
  return bytes;
}

const TAMANOS = { normal: 0x00, alto: 0x01, ancho: 0x10, doble: 0x11 };
const ALINEACION = { izquierda: 0, centro: 1, derecha: 2 };

/**
 * Convierte las líneas de un ticket ({ texto, alinear, negrita, tamano }) en un Buffer ESC/POS
 * listo para enviar a la impresora, terminando con avance de papel y corte.
 */
export function aEscPos(lineas) {
  const b = [ESC, 0x40, ESC, 0x74, 2]; // inicializar + página de códigos PC850
  for (const l of lineas) {
    b.push(ESC, 0x61, ALINEACION[l.alinear ?? 'izquierda']);
    b.push(ESC, 0x45, l.negrita ? 1 : 0);
    b.push(GS, 0x21, TAMANOS[l.tamano ?? 'normal']);
    b.push(...codificar(l.texto), 0x0a);
  }
  b.push(GS, 0x21, 0, ESC, 0x45, 0, ESC, 0x61, 0);
  b.push(ESC, 0x64, 4); // avanzar 4 líneas
  b.push(GS, 0x56, 0x42, 0); // corte parcial
  return Buffer.from(b);
}
