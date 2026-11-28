import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aEscPos, codificar } from '../src/escpos.js';
import { armarTicket, aTexto, envolver, formatearFecha } from '../src/ticket.js';

const contenido = {
  tipo: 'Comanda', destino: 'Cocina', reimpresion: false, numeroPedido: 12, tipoPedido: 'Mesa', mesa: 4,
  responsable: 'Camila Reyes', vinculadoCaja: false, fechaHora: '2026-11-20T01:45:00.000Z',
  items: [{ cantidad: 2, producto: 'Empanada de Pino (Carne)' }, { cantidad: 1, producto: 'Empanada Napolitana con un nombre muy largo que no cabe en una línea' }],
  observacion: 'Una empanada sin aceitunas', motivo: null,
};

test('arma una comanda con área, mesa, pedido, responsable, hora local, productos y nota', () => {
  const texto = aTexto(armarTicket(contenido, { ancho: 48 }));
  assert.match(texto, /^COCINA\n/);
  assert.match(texto, /MESA 4 · #12/);
  assert.match(texto, /Garzón: Camila Reyes/);
  assert.match(texto, /19-11-2026 22:45/); // 01:45 UTC = 22:45 en Chile (horario de verano)
  assert.match(texto, /2 x Empanada de Pino \(Carne\)/);
  assert.match(texto, /NOTA: Una empanada sin aceitunas/);
  for (const linea of texto.split('\n')) assert.ok(linea.length <= 48, `línea demasiado larga: "${linea}"`);
});

test('las líneas largas se envuelven con sangría bajo la cantidad', () => {
  const lineas = armarTicket(contenido, { ancho: 32 }).map((l) => l.texto);
  const i = lineas.findIndex((l) => l.startsWith('1 x Empanada Napolitana'));
  assert.ok(i > 0);
  assert.match(lineas[i + 1], /^ {4}\S/);
});

test('marca anulaciones (con motivo), reimpresiones, pedidos para llevar y mesas de Caja', () => {
  const texto = aTexto(armarTicket({ ...contenido, tipo: 'Anulación', reimpresion: true, mesa: null, vinculadoCaja: true, motivo: 'Cliente se arrepintió' }));
  assert.match(texto, /\*\*\* ANULACIÓN \*\*\*/);
  assert.match(texto, /\*\*\* REIMPRESIÓN \*\*\*/);
  assert.match(texto, /PARA LLEVAR · #12/);
  assert.match(texto, /Caja: Camila Reyes/);
  assert.match(texto, /MOTIVO: Cliente se arrepintió/);
});

test('codifica acentos y ñ en PC850 y reemplaza caracteres no soportados', () => {
  assert.deepEqual(codificar('áéíóúñÑ¿¡'), [0xa0, 0x82, 0xa1, 0xa2, 0xa3, 0xa4, 0xa5, 0xa8, 0xad]);
  assert.deepEqual(codificar('ç'), [0x63]);
  assert.deepEqual(codificar('🍕'), [0x3f]);
});

test('el buffer ESC/POS inicializa, selecciona PC850 y termina con corte de papel', () => {
  const buf = aEscPos([{ texto: 'COCINA', tamano: 'doble', negrita: true, alinear: 'centro' }]);
  assert.deepEqual([...buf.subarray(0, 5)], [0x1b, 0x40, 0x1b, 0x74, 2]);
  assert.deepEqual([...buf.subarray(-4)], [0x1d, 0x56, 0x42, 0]);
  assert.ok(buf.includes(Buffer.from([0x1d, 0x21, 0x11])), 'texto en doble tamaño');
});

test('envolver no corta palabras y parte las que exceden el ancho', () => {
  assert.deepEqual(envolver('uno dos tres', 7), ['uno dos', 'tres']);
  assert.deepEqual(envolver('abcdefghij', 4), ['abcd', 'efgh', 'ij']);
  assert.equal(formatearFecha('2026-07-01T16:05:00Z'), '01-07-2026 12:05');
});

test('comprobante interno: totales con IVA desglosado, propina, pagos y aviso de no tributario', () => {
  const lineas = armarTicket({
    tipo: 'Comprobante', destino: 'Barra', reimpresion: true, idVenta: 15, numeroPedido: 8, tipoPedido: 'Mesa', mesa: 2,
    responsable: 'Camila Reyes', vinculadoCaja: false, fechaHora: '2026-11-20T01:45:00.000Z',
    items: [{ cantidad: 6, producto: 'Empanada de Pino (Carne)', precioUnitario: 2500, subtotal: 15000 }, { cantidad: 1, producto: 'Café', precioUnitario: 1800, subtotal: 1800 }],
    neto: 14118, iva: 2682, total: 16800, propina: 1680, totalPagado: 18480,
    pagos: [{ metodoPago: 'Débito', monto: 15000 }, { metodoPago: 'Efectivo', monto: 3480 }],
  }, { ancho: 48 });
  const texto = aTexto(lineas);
  assert.match(texto, /COMPROBANTE INTERNO DE VENTA/);
  assert.match(texto, /Sin validez tributaria/);
  assert.match(texto, /\*\*\* COPIA \*\*\*/);
  assert.match(texto, /Venta N° 15 +19-11-2026 22:45/);
  assert.match(texto, /Mesa 2 · Pedido #8/);
  assert.match(texto, /6 x Empanada de Pino \(Carne\) +\$15\.000/);
  assert.match(texto, /\$2\.500 c\/u/);
  assert.match(texto, /IVA \(19%\) +\$2\.682/);
  assert.match(texto, /TOTAL PAGADO +\$18\.480/);
  assert.match(texto, /Débito +\$15\.000/);
  for (const linea of texto.split('\n')) assert.ok(linea.length <= 48, `línea demasiado larga: "${linea}"`);
});
