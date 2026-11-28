import { AppDataSource } from '../../config/data-source';
import { sumarDias } from '../../utils/fechas';
import { HttpError } from '../../utils/http-error';
import { minutosDe, obtenerHorario } from '../configuracion/configuracion';
import { alertasStock } from '../inventario/inventario.service';

/**
 * RF-12: métricas del período. Todo se calcula desde las tablas (no hay tablas de reportes),
 * para no duplicar datos ni generar descuadres (diccionario de datos, sección 6).
 *
 * Alcance (solo lo que pide RF-12): ventas por día, semana y mes; ticket promedio general y por
 * persona; rotación y ocupación de mesas; propinas y rendimiento por garzón; productos más y menos
 * vendidos; ventas por categoría, franja horaria y medio de pago; alertas de stock bajo y próximo
 * a vencer; y margen bruto estimado por producto según su costo de compra.
 * Para leer mejor esas métricas se agregan: el mismo cálculo para el período anterior (comparación),
 * la franja horaria separada por día de la semana y la matriz de rentabilidad (unidades × margen).
 *
 * Definiciones:
 * - Ventas = consumo con IVA (Subtotal_Neto + Monto_IVA). La propina se informa aparte.
 * - Ticket promedio = ventas / cantidad de ventas. Ticket por persona = ventas de mesas / comensales.
 * - Rotación de mesa = Fecha_Hora_Cierre − Fecha_Hora_Apertura (solo pedidos de mesa pagados).
 * - Ocupación = minutos ocupados / (minutos del horario de atención × días × mesas).
 * - Margen bruto estimado por producto = venta neta − costo de los lotes descontados (FEFO) en esas ventas.
 */

export type Agrupacion = 'dia' | 'semana' | 'mes';

const n = (v: unknown) => Number(v ?? 0);
const dias = (desde: string, hasta: string) =>
  Math.round((Date.parse(hasta) - Date.parse(desde)) / 86400000) + 1;

function rango(desde: string, hasta: string): [string, string] {
  return [`${desde} 00:00:00`, `${hasta} 23:59:59`];
}

async function kpis(desde: string, hasta: string) {
  const [f] = await AppDataSource.query(
    `SELECT COUNT(*) AS cantidad, SUM(v.subtotal_neto) AS neto, SUM(v.monto_iva) AS iva,
            SUM(CASE WHEN p.tipo_pedido = 'Mesa' THEN v.subtotal_neto + v.monto_iva END) AS ventas_mesa,
            SUM(CASE WHEN p.tipo_pedido = 'Mesa' THEN p.cantidad_comensales END) AS comensales
       FROM venta v JOIN pedido p ON p.id_pedido = v.id_pedido
      WHERE v.fecha_hora_pago BETWEEN ? AND ?`,
    rango(desde, hasta),
  );
  const cantidad = n(f.cantidad);
  const ventas = n(f.neto) + n(f.iva);
  const comensales = n(f.comensales);
  return {
    /** Ventas del período (suma de las ventas por día). */
    ventas,
    ticketPromedio: cantidad ? Math.round(ventas / cantidad) : 0,
    ticketPorPersona: comensales ? Math.round(n(f.ventas_mesa) / comensales) : 0,
    comensales,
  };
}

async function serie(desde: string, hasta: string, agrupacion: Agrupacion) {
  const clave = {
    dia: "DATE_FORMAT(v.fecha_hora_pago, '%Y-%m-%d')",
    semana:
      "DATE_FORMAT(DATE_SUB(DATE(v.fecha_hora_pago), INTERVAL WEEKDAY(v.fecha_hora_pago) DAY), '%Y-%m-%d')",
    mes: "DATE_FORMAT(v.fecha_hora_pago, '%Y-%m-01')",
  }[agrupacion];
  const filas: Record<string, unknown>[] = await AppDataSource.query(
    `SELECT ${clave} AS periodo, COUNT(*) AS cantidad, SUM(v.subtotal_neto + v.monto_iva) AS ventas
       FROM venta v WHERE v.fecha_hora_pago BETWEEN ? AND ? GROUP BY periodo ORDER BY periodo`,
    rango(desde, hasta),
  );
  const porClave = new Map(filas.map((f) => [String(f.periodo).slice(0, 10), f]));
  // Completa los días sin ventas para que el gráfico no salte fechas.
  const claves: string[] = [];
  if (agrupacion === 'dia') for (let d = desde; d <= hasta; d = sumarDias(d, 1)) claves.push(d);
  else claves.push(...porClave.keys());
  return claves.map((k) => ({
    periodo: k,
    cantidad: n(porClave.get(k)?.cantidad),
    ventas: n(porClave.get(k)?.ventas),
  }));
}

async function porHora(desde: string, hasta: string) {
  const filas: Record<string, unknown>[] = await AppDataSource.query(
    `SELECT HOUR(v.fecha_hora_pago) AS hora, COUNT(*) AS cantidad, SUM(v.subtotal_neto + v.monto_iva) AS ventas
       FROM venta v WHERE v.fecha_hora_pago BETWEEN ? AND ? GROUP BY hora ORDER BY hora`,
    rango(desde, hasta),
  );
  return filas.map((f) => ({ hora: n(f.hora), cantidad: n(f.cantidad), ventas: n(f.ventas) }));
}

/** Ventas por día de la semana (0 = lunes) y hora: base del mapa de calor de horas pico. */
async function porDiaHora(desde: string, hasta: string) {
  const filas: Record<string, unknown>[] = await AppDataSource.query(
    `SELECT WEEKDAY(v.fecha_hora_pago) AS dia, HOUR(v.fecha_hora_pago) AS hora, COUNT(*) AS cantidad,
            SUM(v.subtotal_neto + v.monto_iva) AS ventas
       FROM venta v WHERE v.fecha_hora_pago BETWEEN ? AND ? GROUP BY dia, hora ORDER BY dia, hora`,
    rango(desde, hasta),
  );
  return filas.map((f) => ({ dia: n(f.dia), hora: n(f.hora), cantidad: n(f.cantidad), ventas: n(f.ventas) }));
}

async function porMedioPago(desde: string, hasta: string) {
  const filas: Record<string, unknown>[] = await AppDataSource.query(
    `SELECT pg.metodo_pago AS metodo, SUM(pg.monto) AS monto, COUNT(DISTINCT pg.id_venta) AS ventas
       FROM pago pg JOIN venta v ON v.id_venta = pg.id_venta
      WHERE v.fecha_hora_pago BETWEEN ? AND ? GROUP BY pg.metodo_pago ORDER BY monto DESC`,
    rango(desde, hasta),
  );
  return filas.map((f) => ({ metodoPago: String(f.metodo), monto: n(f.monto), ventas: n(f.ventas) }));
}

/** Unidades, ventas, costo FEFO y margen por producto (incluye los disponibles sin ventas). */
async function productos(desde: string, hasta: string) {
  const ventas: Record<string, unknown>[] = await AppDataSource.query(
    `SELECT d.id_producto AS id, SUM(d.cantidad) AS unidades, SUM(d.cantidad * d.precio_unitario_cobrado) AS ventas
       FROM detalle_pedido d
       JOIN comanda c ON c.id_comanda = d.id_comanda
       JOIN venta v ON v.id_pedido = c.id_pedido
      WHERE d.estado = 'Activo' AND v.fecha_hora_pago BETWEEN ? AND ?
      GROUP BY d.id_producto`,
    rango(desde, hasta),
  );
  const costos: Record<string, unknown>[] = await AppDataSource.query(
    `SELECT d.id_producto AS id, SUM(-mv.cantidad * l.costo_unitario) AS costo
       FROM movimiento_inventario mv
       JOIN inventario_lote l ON l.id_lote = mv.id_lote
       JOIN detalle_pedido d ON d.id_detalle_pedido = mv.id_detalle_pedido
       JOIN comanda c ON c.id_comanda = d.id_comanda
       JOIN venta v ON v.id_pedido = c.id_pedido
      WHERE mv.tipo_movimiento = 'Venta' AND v.fecha_hora_pago BETWEEN ? AND ?
      GROUP BY d.id_producto`,
    rango(desde, hasta),
  );
  const catalogo: Record<string, unknown>[] = await AppDataSource.query(
    `SELECT p.id_producto AS id, p.nombre, p.controla_inventario, p.disponibilidad, c.nombre_categoria AS categoria
       FROM producto_menu p JOIN categoria c ON c.id_categoria = p.id_categoria`,
  );
  const v = new Map(ventas.map((f) => [n(f.id), f]));
  const co = new Map(costos.map((f) => [n(f.id), n(f.costo)]));
  return catalogo
    .filter((p) => v.has(n(p.id)) || Number(p.disponibilidad) === 1)
    .map((p) => {
      const id = n(p.id);
      const bruto = n(v.get(id)?.ventas);
      const neto = Math.round(bruto / 1.19);
      const controla = Number(p.controla_inventario) === 1;
      const costo = controla && co.has(id) ? co.get(id)! : null;
      return {
        idProducto: id,
        producto: String(p.nombre),
        categoria: String(p.categoria),
        unidades: n(v.get(id)?.unidades),
        ventas: bruto,
        ventasNetas: neto,
        costo,
        margen: costo === null ? null : neto - costo,
        margenPct: costo === null || neto === 0 ? null : Math.round(((neto - costo) / neto) * 1000) / 10,
      };
    })
    .sort((a, b) => b.unidades - a.unidades || b.ventas - a.ventas);
}

/** Propinas y rendimiento por garzón. Las mesas vinculadas a Caja se agrupan como "Caja". */
async function garzones(desde: string, hasta: string) {
  const filas: Record<string, unknown>[] = await AppDataSource.query(
    `SELECT CASE WHEN p.vinculado_caja = 1 THEN 'Caja' ELSE u.nombre END AS responsable,
            MAX(p.vinculado_caja) AS es_caja,
            COUNT(*) AS atenciones, SUM(v.subtotal_neto + v.monto_iva) AS ventas, SUM(v.propina) AS propinas,
            SUM(COALESCE(p.cantidad_comensales, 0)) AS comensales
       FROM venta v JOIN pedido p ON p.id_pedido = v.id_pedido JOIN usuario u ON u.id_usuario = p.id_usuario
      WHERE v.fecha_hora_pago BETWEEN ? AND ?
      GROUP BY responsable ORDER BY ventas DESC`,
    rango(desde, hasta),
  );
  return filas.map((f) => ({
    responsable: String(f.responsable),
    esCaja: n(f.es_caja) === 1,
    atenciones: n(f.atenciones),
    ventas: n(f.ventas),
    propinas: n(f.propinas),
    comensales: n(f.comensales),
    ticketPromedio: n(f.atenciones) ? Math.round(n(f.ventas) / n(f.atenciones)) : 0,
    propinaPct: n(f.ventas) ? Math.round((n(f.propinas) / n(f.ventas)) * 1000) / 10 : 0,
  }));
}

/** Rotación (minutos por atención) y ocupación de mesas según el horario de atención. */
async function mesas(desde: string, hasta: string) {
  const horario = await obtenerHorario();
  const minutosDia = minutosDe(horario.horaCierre) - minutosDe(horario.horaApertura);
  const nDias = dias(desde, hasta);
  const filas: Record<string, unknown>[] = await AppDataSource.query(
    `SELECT m.id_mesa, m.ubicacion, m.capacidad_personas,
            COUNT(p.id_pedido) AS atenciones,
            COALESCE(SUM(TIMESTAMPDIFF(MINUTE, p.fecha_hora_apertura, p.fecha_hora_cierre)), 0) AS minutos
       FROM mesa m
       LEFT JOIN pedido p ON p.id_mesa = m.id_mesa AND p.estado_pedido = 'Pagado'
                          AND p.fecha_hora_cierre BETWEEN ? AND ?
      GROUP BY m.id_mesa ORDER BY m.id_mesa`,
    rango(desde, hasta),
  );
  const disponible = minutosDia * nDias;
  const lista = filas.map((f) => ({
    idMesa: n(f.id_mesa),
    ubicacion: String(f.ubicacion),
    capacidad: n(f.capacidad_personas),
    atenciones: n(f.atenciones),
    rotacionMinutos: n(f.atenciones) ? Math.round(n(f.minutos) / n(f.atenciones)) : null,
    ocupacionPct: disponible ? Math.min(100, Math.round((n(f.minutos) / disponible) * 1000) / 10) : 0,
  }));
  const totalMinutos = filas.reduce((s, f) => s + n(f.minutos), 0);
  const totalAtenciones = lista.reduce((s, m) => s + m.atenciones, 0);
  return {
    horario,
    dias: nDias,
    rotacionPromedioMinutos: totalAtenciones ? Math.round(totalMinutos / totalAtenciones) : null,
    ocupacionPct:
      disponible && lista.length
        ? Math.min(100, Math.round((totalMinutos / (disponible * lista.length)) * 1000) / 10)
        : 0,
    mesas: lista,
  };
}

const mediana = (xs: number[]) => {
  if (!xs.length) return 0;
  const o = [...xs].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
};

/**
 * Matriz de rentabilidad (ingeniería de menú): cada producto vendido con costo registrado se ubica
 * según sus unidades y su margen %, comparados con la mediana de ambos.
 */
function rentabilidad(
  prods: { producto: string; categoria: string; unidades: number; margenPct: number | null }[],
) {
  const conMargen = prods.filter((p) => p.unidades > 0 && p.margenPct !== null);
  const medianaUnidades = mediana(conMargen.map((p) => p.unidades));
  const medianaMargenPct = mediana(conMargen.map((p) => p.margenPct as number));
  const cuadrante = (u: number, m: number) =>
    u >= medianaUnidades
      ? m >= medianaMargenPct
        ? 'Estrella'
        : 'Popular de bajo margen'
      : m >= medianaMargenPct
        ? 'Rentable poco vendido'
        : 'A revisar';
  return {
    medianaUnidades,
    medianaMargenPct,
    productos: conMargen.map((p) => ({
      producto: p.producto,
      categoria: p.categoria,
      unidades: p.unidades,
      margenPct: p.margenPct as number,
      cuadrante: cuadrante(p.unidades, p.margenPct as number),
    })),
  };
}

/** Período inmediatamente anterior con la misma cantidad de días (1–20 nov → 12–31 oct). */
export function periodoAnterior(desde: string, hasta: string) {
  const d = dias(desde, hasta);
  return { desde: sumarDias(desde, -d), hasta: sumarDias(desde, -1) };
}

export function validarPeriodo(desde: string, hasta: string) {
  if (desde > hasta) throw new HttpError(400, 'La fecha "desde" debe ser anterior o igual a "hasta"');
  if (dias(desde, hasta) > 366) throw new HttpError(400, 'El período no puede superar un año');
}

export async function reporte(desde: string, hasta: string, agrupacion: Agrupacion) {
  validarPeriodo(desde, hasta);
  const ant = periodoAnterior(desde, hasta);
  const [k, s, h, dh, mp, prods, g, ms, al, kAnt, sAnt, msAnt] = await Promise.all([
    kpis(desde, hasta),
    serie(desde, hasta, agrupacion),
    porHora(desde, hasta),
    porDiaHora(desde, hasta),
    porMedioPago(desde, hasta),
    productos(desde, hasta),
    garzones(desde, hasta),
    mesas(desde, hasta),
    alertasStock(),
    kpis(ant.desde, ant.hasta),
    serie(ant.desde, ant.hasta, agrupacion),
    mesas(ant.desde, ant.hasta),
  ]);

  const categorias = new Map<string, { categoria: string; unidades: number; ventas: number }>();
  for (const p of prods) {
    const c = categorias.get(p.categoria) ?? { categoria: p.categoria, unidades: 0, ventas: 0 };
    c.unidades += p.unidades;
    c.ventas += p.ventas;
    categorias.set(p.categoria, c);
  }

  return {
    periodo: { desde, hasta, dias: dias(desde, hasta), agrupacion },
    kpis: k,
    serie: s,
    porHora: h,
    porDiaHora: dh,
    porMedioPago: mp,
    porCategoria: [...categorias.values()].sort((a, b) => b.ventas - a.ventas),
    productos: prods,
    rentabilidad: rentabilidad(prods),
    garzones: g,
    mesas: ms,
    anterior: {
      periodo: { ...ant, dias: dias(ant.desde, ant.hasta) },
      kpis: kAnt,
      serie: sAnt,
      ocupacionPct: msAnt.ocupacionPct,
      rotacionPromedioMinutos: msAnt.rotacionPromedioMinutos,
    },
    alertas: {
      stockBajo: al.stockBajo.map((p) => ({
        producto: p.nombre,
        categoria: p.categoria,
        disponible: p.disponible,
        stockMinimo: p.stockMinimo,
      })),
      porVencer: al.porVencer.map((l) => ({
        producto: l.producto,
        idLote: l.idLote,
        stockActual: l.stockActual,
        fechaVencimiento: l.fechaVencimiento,
        diasParaVencer: l.diasParaVencer,
      })),
    },
  };
}
