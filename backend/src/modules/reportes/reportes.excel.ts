import ExcelJS from 'exceljs';
import type { reporte } from './reportes.service';

type Reporte = Awaited<ReturnType<typeof reporte>>;
type Formato = 'texto' | 'entero' | 'clp' | 'pct' | 'minutos' | 'fecha';
type Fila = Record<string, unknown>;

interface Columna {
  titulo: string;
  valor: (f: Fila) => unknown;
  formato?: Formato;
}

export interface Seccion {
  id: string;
  categoria: string;
  titulo: string;
  /** Nombre de la hoja en Excel (máximo 31 caracteres). */
  hoja: string;
  columnas: Columna[];
  filas: (r: Reporte) => Fila[];
}

const c = (titulo: string, campo: string, formato: Formato = 'texto'): Columna => ({
  titulo,
  valor: (f) => f[campo],
  formato,
});

const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** Variación % respecto del período anterior (null si el anterior no tiene datos). */
export const variacion = (actual: unknown, anterior: unknown) =>
  typeof actual === 'number' && typeof anterior === 'number' && anterior !== 0
    ? Math.round(((actual - anterior) / anterior) * 1000) / 10
    : null;

const productoCols = [
  c('Producto', 'producto'),
  c('Categoría', 'categoria'),
  c('Unidades', 'unidades', 'entero'),
  c('Ventas (con IVA)', 'ventas', 'clp'),
  c('Ventas netas', 'ventasNetas', 'clp'),
  c('Costo', 'costo', 'clp'),
  c('Margen bruto', 'margen', 'clp'),
  c('Margen %', 'margenPct', 'pct'),
];

/**
 * Catálogo de secciones del reporte (RF-12). Lo usan la exportación a Excel y la pantalla
 * (pestañas por categoría, buscador y selector de exportación) para que siempre coincidan.
 */
export const SECCIONES: Seccion[] = [
  {
    id: 'resumen',
    hoja: 'Resumen',
    categoria: 'Resumen',
    titulo: 'Indicadores del período',
    columnas: [
      c('Indicador', 'indicador'),
      c('Valor', 'valor'),
      c('Período anterior', 'anterior'),
      c('Variación %', 'variacion', 'pct'),
    ],
    filas: (r) =>
      [
        ['Ventas del período (con IVA)', r.kpis.ventas, r.anterior.kpis.ventas],
        ['Ticket promedio general', r.kpis.ticketPromedio, r.anterior.kpis.ticketPromedio],
        ['Ticket promedio por persona', r.kpis.ticketPorPersona, r.anterior.kpis.ticketPorPersona],
        ['Ocupación de mesas (%)', r.mesas.ocupacionPct, r.anterior.ocupacionPct],
        [
          'Rotación promedio de mesas (minutos)',
          r.mesas.rotacionPromedioMinutos,
          r.anterior.rotacionPromedioMinutos,
        ],
      ].map(([indicador, valor, anterior]) => ({
        indicador,
        valor,
        anterior,
        variacion: variacion(valor, anterior),
      })),
  },
  {
    id: 'ventas-periodo',
    hoja: 'Ventas por período',
    categoria: 'Ventas',
    titulo: 'Ventas por período',
    columnas: [
      c('Período (desde)', 'periodo', 'fecha'),
      c('N° ventas', 'cantidad', 'entero'),
      c('Ventas', 'ventas', 'clp'),
    ],
    filas: (r) => r.serie,
  },
  {
    id: 'ventas-hora',
    hoja: 'Ventas por hora',
    categoria: 'Ventas',
    titulo: 'Ventas por franja horaria',
    columnas: [
      {
        titulo: 'Franja',
        valor: (f) => `${String(f.hora).padStart(2, '0')}:00–${String(f.hora).padStart(2, '0')}:59`,
      },
      c('N° ventas', 'cantidad', 'entero'),
      c('Ventas', 'ventas', 'clp'),
    ],
    filas: (r) => r.porHora,
  },
  {
    id: 'ventas-dia-hora',
    hoja: 'Ventas por día y hora',
    categoria: 'Ventas',
    titulo: 'Ventas por día de la semana y hora',
    columnas: [
      { titulo: 'Día', valor: (f) => DIAS_SEMANA[Number(f.dia)] },
      {
        titulo: 'Franja',
        valor: (f) => `${String(f.hora).padStart(2, '0')}:00–${String(f.hora).padStart(2, '0')}:59`,
      },
      c('N° ventas', 'cantidad', 'entero'),
      c('Ventas', 'ventas', 'clp'),
    ],
    filas: (r) => r.porDiaHora,
  },
  {
    id: 'ventas-categoria',
    hoja: 'Ventas por categoría',
    categoria: 'Ventas',
    titulo: 'Ventas por categoría',
    columnas: [
      c('Categoría', 'categoria'),
      c('Unidades', 'unidades', 'entero'),
      c('Ventas', 'ventas', 'clp'),
    ],
    filas: (r) => r.porCategoria,
  },
  {
    id: 'ventas-medio-pago',
    hoja: 'Medios de pago',
    categoria: 'Ventas',
    titulo: 'Ventas por medio de pago',
    columnas: [
      c('Medio de pago', 'metodoPago'),
      c('N° ventas', 'ventas', 'entero'),
      c('Monto pagado', 'monto', 'clp'),
    ],
    filas: (r) => r.porMedioPago,
  },
  {
    id: 'productos-mas-vendidos',
    hoja: 'Más vendidos',
    categoria: 'Productos',
    titulo: 'Productos más vendidos',
    columnas: productoCols,
    filas: (r) => r.productos.filter((p) => p.unidades > 0).slice(0, 10),
  },
  {
    id: 'productos-menos-vendidos',
    hoja: 'Menos vendidos',
    categoria: 'Productos',
    titulo: 'Productos menos vendidos',
    columnas: productoCols,
    filas: (r) =>
      [...r.productos].sort((a, b) => a.unidades - b.unidades || a.ventas - b.ventas).slice(0, 10),
  },
  {
    id: 'productos-margen',
    hoja: 'Margen por producto',
    categoria: 'Productos',
    titulo: 'Margen bruto estimado por producto',
    columnas: productoCols,
    filas: (r) => r.productos,
  },
  {
    id: 'productos-rentabilidad',
    hoja: 'Matriz de rentabilidad',
    categoria: 'Productos',
    titulo: 'Matriz de rentabilidad (unidades × margen)',
    columnas: [
      c('Producto', 'producto'),
      c('Categoría', 'categoria'),
      c('Unidades', 'unidades', 'entero'),
      c('Margen %', 'margenPct', 'pct'),
      c('Cuadrante', 'cuadrante'),
    ],
    filas: (r) => r.rentabilidad.productos,
  },
  {
    id: 'garzones',
    hoja: 'Garzones',
    categoria: 'Garzones',
    titulo: 'Propinas y rendimiento por garzón',
    columnas: [
      c('Responsable', 'responsable'),
      c('Atenciones', 'atenciones', 'entero'),
      c('Comensales', 'comensales', 'entero'),
      c('Ventas', 'ventas', 'clp'),
      c('Ticket promedio', 'ticketPromedio', 'clp'),
      c('Propinas', 'propinas', 'clp'),
      c('Propina %', 'propinaPct', 'pct'),
    ],
    filas: (r) => r.garzones,
  },
  {
    id: 'mesas',
    hoja: 'Mesas',
    categoria: 'Mesas',
    titulo: 'Rotación y ocupación de mesas',
    columnas: [
      { titulo: 'Mesa', valor: (f) => `Mesa ${f.idMesa}` },
      c('Ubicación', 'ubicacion'),
      c('Atenciones', 'atenciones', 'entero'),
      c('Rotación promedio (min)', 'rotacionMinutos', 'minutos'),
      c('Ocupación %', 'ocupacionPct', 'pct'),
    ],
    filas: (r) => r.mesas.mesas,
  },
  {
    id: 'alertas-stock-bajo',
    hoja: 'Stock bajo',
    categoria: 'Inventario',
    titulo: 'Alertas de stock bajo',
    columnas: [
      c('Producto', 'producto'),
      c('Categoría', 'categoria'),
      c('Disponible', 'disponible', 'entero'),
      c('Stock mínimo', 'stockMinimo', 'entero'),
    ],
    filas: (r) => r.alertas.stockBajo,
  },
  {
    id: 'alertas-por-vencer',
    hoja: 'Próximos a vencer',
    categoria: 'Inventario',
    titulo: 'Alertas de productos próximos a vencer',
    columnas: [
      c('Producto', 'producto'),
      c('Lote', 'idLote', 'entero'),
      c('Stock', 'stockActual', 'entero'),
      c('Vence', 'fechaVencimiento', 'fecha'),
      c('Días para vencer', 'diasParaVencer', 'entero'),
    ],
    filas: (r) => r.alertas.porVencer,
  },
];

export const catalogoSecciones = () =>
  SECCIONES.map(({ id, categoria, titulo }) => ({ id, categoria, titulo }));

const FORMATOS: Partial<Record<Formato, string>> = {
  entero: '#,##0',
  clp: '"$"#,##0;[Red]-"$"#,##0',
  pct: '0.0"%"',
  minutos: '0',
};

/** Nombre de hoja válido en Excel: máximo 31 caracteres y sin : \ / ? * [ ]. */
const nombreHoja = (t: string) => t.replace(/[:\\/?*[\]]/g, '').slice(0, 31);

/** Genera el .xlsx con una hoja por sección elegida (en el orden del catálogo). */
export async function generarExcel(r: Reporte, ids: string[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Rey Mago POS';
  wb.created = new Date();
  const elegidas = SECCIONES.filter((s) => ids.includes(s.id));

  for (const s of elegidas) {
    const ws = wb.addWorksheet(nombreHoja(s.hoja));
    ws.addRow([`Rey Mago · ${s.titulo}`]).font = { bold: true, size: 13 };
    ws.addRow([`Período: ${r.periodo.desde} a ${r.periodo.hasta}`]).font = {
      italic: true,
      color: { argb: 'FF6B7280' },
    };
    ws.addRow([]);
    const cab = ws.addRow(s.columnas.map((col) => col.titulo));
    cab.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFF6F0DC' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF10203F' } };
    });
    const filas = s.filas(r);
    for (const f of filas) {
      const fila = ws.addRow(
        s.columnas.map((col) => {
          const v = col.valor(f);
          return v === null || v === undefined ? '' : v;
        }),
      );
      s.columnas.forEach((col, i) => {
        const fmt = FORMATOS[col.formato ?? 'texto'];
        if (fmt) fila.getCell(i + 1).numFmt = fmt;
      });
    }
    if (!filas.length) ws.addRow(['Sin datos en el período']);
    s.columnas.forEach((col, i) => {
      ws.getColumn(i + 1).width = Math.max(
        col.titulo.length + 4,
        col.formato === 'texto' || !col.formato ? 26 : 14,
      );
    });
    ws.views = [{ state: 'frozen', ySplit: 4 }];
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
