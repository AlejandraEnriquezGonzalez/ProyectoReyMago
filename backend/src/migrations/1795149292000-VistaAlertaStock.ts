import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Vista ALERTA_STOCK (diccionario de datos, sección 6: "Es vista, no tabla").
 * Productos con control de inventario cuyo stock disponible es menor o igual a su stock mínimo.
 * Stock disponible = stock de lotes no vencidos − unidades en líneas activas de pedidos abiertos.
 *
 * Usa CURDATE(): la zona horaria de la sesión MySQL debe ser America/Santiago
 * (en AWS RDS: parámetro time_zone del grupo de parámetros).
 */
export class VistaAlertaStock1795149292000 implements MigrationInterface {
  name = 'VistaAlertaStock1795149292000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE VIEW \`alerta_stock\` AS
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
              SELECT d.id_producto, SUM(d.cantidad) AS reservado
                FROM detalle_pedido d
                JOIN comanda co ON co.id_comanda = d.id_comanda
                JOIN pedido pe ON pe.id_pedido = co.id_pedido
               WHERE d.estado = 'Activo' AND pe.estado_pedido = 'Abierto'
               GROUP BY d.id_producto
             ) r ON r.id_producto = p.id_producto
       WHERE p.controla_inventario = 1
         AND COALESCE(l.vigente, 0) - COALESCE(r.reservado, 0) <= p.stock_minimo`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP VIEW `alerta_stock`');
  }
}
