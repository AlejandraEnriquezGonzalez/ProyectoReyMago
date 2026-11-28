import type { MigrationInterface, QueryRunner } from 'typeorm';

const vistaAlertaStock = (reservado: string) => `
      CREATE OR REPLACE VIEW \`alerta_stock\` AS
      SELECT p.id_producto, p.nombre, p.id_categoria, c.nombre_categoria, p.stock_minimo,
             COALESCE(l.vigente, 0) AS stock_vigente,
             COALESCE(r.reservado, 0) AS reservado,
             COALESCE(l.vigente, 0) - COALESCE(r.reservado, 0) AS stock_disponible
        FROM producto_menu p
        JOIN categoria c ON c.id_categoria = p.id_categoria
        LEFT JOIN (
              SELECT id_producto, SUM(stock_actual) AS vigente
                FROM inventario_lote
               WHERE fecha_vencimiento IS NULL OR fecha_vencimiento >= CURDATE()
               GROUP BY id_producto
             ) l ON l.id_producto = p.id_producto
        LEFT JOIN (
${reservado}
             ) r ON r.id_producto = p.id_producto
       WHERE p.controla_inventario = 1
         AND COALESCE(l.vigente, 0) - COALESCE(r.reservado, 0) <= p.stock_minimo`;

/** Stock reservado partiendo de los pedidos abiertos (pocos), no de todo el historial de líneas. */
const RESERVADO_DESDE_PEDIDOS = `
              SELECT d.id_producto, SUM(d.cantidad) AS reservado
                FROM pedido pe
                JOIN comanda co ON co.id_pedido = pe.id_pedido
                JOIN detalle_pedido d ON d.id_comanda = co.id_comanda
               WHERE pe.estado_pedido = 'Abierto' AND d.estado = 'Activo'
               GROUP BY d.id_producto`;

/** Versión anterior (migración VistaAlertaStock), para revertir. */
const RESERVADO_DESDE_LINEAS = `
              SELECT d.id_producto, SUM(d.cantidad) AS reservado
                FROM detalle_pedido d
                JOIN comanda co ON co.id_comanda = d.id_comanda
                JOIN pedido pe ON pe.id_pedido = co.id_pedido
               WHERE d.estado = 'Activo' AND pe.estado_pedido = 'Abierto'
               GROUP BY d.id_producto`;

/**
 * Hallazgos de la prueba de carga con volumen (RNF-04, docs/rendimiento.md):
 * - Índice por fecha de pago en VENTA: todos los reportes de RF-12 filtran por ella; sin índice,
 *   el tiempo crecía con el historial completo y no con el período consultado.
 * - Índice por estado en PEDIDO: el stock reservado y la cola de comandas buscan pedidos abiertos.
 * - La vista ALERTA_STOCK calcula lo reservado desde los pedidos abiertos.
 * - Fila de CONFIGURACION que sirve de candado del correlativo diario de pedidos: serializa la
 *   asignación del número cuando varios usuarios abren pedidos a la vez, sin deadlocks.
 */
export class RendimientoYNumeroPedido1795160000000 implements MigrationInterface {
  name = 'RendimientoYNumeroPedido1795160000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE INDEX `idx_venta_fecha_pago` ON `venta` (`fecha_hora_pago`)');
    await queryRunner.query('CREATE INDEX `idx_pedido_estado` ON `pedido` (`estado_pedido`)');
    await queryRunner.query(vistaAlertaStock(RESERVADO_DESDE_PEDIDOS));
    await queryRunner.query(
      "INSERT INTO `configuracion` (`clave`, `valor`) VALUES ('candado_numero_pedido', 'Uso interno: no editar')",
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query("DELETE FROM `configuracion` WHERE `clave` = 'candado_numero_pedido'");
    await queryRunner.query(vistaAlertaStock(RESERVADO_DESDE_LINEAS));
    await queryRunner.query('DROP INDEX `idx_pedido_estado` ON `pedido`');
    await queryRunner.query('DROP INDEX `idx_venta_fecha_pago` ON `venta`');
  }
}
