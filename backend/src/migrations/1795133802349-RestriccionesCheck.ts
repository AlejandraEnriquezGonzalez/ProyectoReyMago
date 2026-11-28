import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Restricciones CHECK de integridad (RNF-01, RNF-03, RNF-09).
 * TypeORM no genera CHECK para MySQL, por eso se escriben en esta migración.
 * Fuente: decoradores @Check de src/entities.
 */
export class RestriccionesCheck1795133802349 implements MigrationInterface {
  name = 'RestriccionesCheck1795133802349';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `movimiento_caja` ADD CONSTRAINT `chk_movcaja_monto` CHECK (`monto` > 0)',
    );
    await queryRunner.query(
      "ALTER TABLE `movimiento_caja` ADD CONSTRAINT `chk_movcaja_tipo` CHECK (`tipo` IN ('Deposito', 'Pago Proveedor'))",
    );
    await queryRunner.query(
      "ALTER TABLE `categoria` ADD CONSTRAINT `chk_categoria_impresora` CHECK (`impresora_destino` IN ('Cocina', 'Barra'))",
    );
    await queryRunner.query(
      "ALTER TABLE `movimiento_inventario` ADD CONSTRAINT `chk_movinv_detalle_venta` CHECK ((`tipo_movimiento` = 'Venta') = (`id_detalle_pedido` IS NOT NULL))",
    );
    await queryRunner.query(
      "ALTER TABLE `movimiento_inventario` ADD CONSTRAINT `chk_movinv_motivo_merma` CHECK (`tipo_movimiento` <> 'Merma' OR `motivo` IS NOT NULL)",
    );
    await queryRunner.query(
      'ALTER TABLE `movimiento_inventario` ADD CONSTRAINT `chk_movinv_cantidad` CHECK (`cantidad` <> 0)',
    );
    await queryRunner.query(
      "ALTER TABLE `movimiento_inventario` ADD CONSTRAINT `chk_movinv_tipo` CHECK (`tipo_movimiento` IN ('Ingreso', 'Venta', 'Merma', 'Ajuste'))",
    );
    await queryRunner.query(
      'ALTER TABLE `inventario_lote` ADD CONSTRAINT `chk_lote_vencimiento` CHECK (`fecha_vencimiento` IS NULL OR `fecha_vencimiento` >= cast(`fecha_ingreso` as date))',
    );
    await queryRunner.query(
      'ALTER TABLE `inventario_lote` ADD CONSTRAINT `chk_lote_costo` CHECK (`costo_unitario` >= 0)',
    );
    await queryRunner.query(
      'ALTER TABLE `inventario_lote` ADD CONSTRAINT `chk_lote_stock` CHECK (`stock_actual` BETWEEN 0 AND `cantidad_inicial`)',
    );
    await queryRunner.query(
      'ALTER TABLE `inventario_lote` ADD CONSTRAINT `chk_lote_cantidad_inicial` CHECK (`cantidad_inicial` > 0)',
    );
    await queryRunner.query(
      'ALTER TABLE `producto_menu` ADD CONSTRAINT `chk_producto_stock_minimo_si_controla` CHECK (`controla_inventario` = 0 OR `stock_minimo` IS NOT NULL)',
    );
    await queryRunner.query(
      'ALTER TABLE `producto_menu` ADD CONSTRAINT `chk_producto_stock_minimo` CHECK (`stock_minimo` IS NULL OR `stock_minimo` >= 0)',
    );
    await queryRunner.query(
      'ALTER TABLE `producto_menu` ADD CONSTRAINT `chk_producto_precio` CHECK (`precio_venta` BETWEEN 1 AND 1000000)',
    );
    await queryRunner.query(
      "ALTER TABLE `detalle_pedido` ADD CONSTRAINT `chk_detalle_estado` CHECK (`estado` IN ('Activo', 'Cancelado'))",
    );
    await queryRunner.query(
      'ALTER TABLE `detalle_pedido` ADD CONSTRAINT `chk_detalle_precio` CHECK (`precio_unitario_cobrado` >= 0)',
    );
    await queryRunner.query(
      'ALTER TABLE `detalle_pedido` ADD CONSTRAINT `chk_detalle_cantidad` CHECK (`cantidad` BETWEEN 1 AND 999)',
    );
    await queryRunner.query(
      "ALTER TABLE `comanda` ADD CONSTRAINT `chk_comanda_estado` CHECK (`estado_preparacion` IN ('En Preparación', 'Entregado', 'Cancelada'))",
    );
    await queryRunner.query(
      "ALTER TABLE `comanda` ADD CONSTRAINT `chk_comanda_destino` CHECK (`destino` IN ('Cocina', 'Barra'))",
    );
    await queryRunner.query(
      "ALTER TABLE `mesa` ADD CONSTRAINT `chk_mesa_estado` CHECK (`estado` IN ('Disponible', 'Ocupada'))",
    );
    await queryRunner.query(
      'ALTER TABLE `mesa` ADD CONSTRAINT `chk_mesa_capacidad` CHECK (`capacidad_personas` > 0)',
    );
    await queryRunner.query(
      'ALTER TABLE `pedido` ADD CONSTRAINT `chk_pedido_numero` CHECK (`numero_pedido` > 0)',
    );
    await queryRunner.query(
      'ALTER TABLE `pedido` ADD CONSTRAINT `chk_pedido_comensales` CHECK (`cantidad_comensales` IS NULL OR `cantidad_comensales` > 0)',
    );
    await queryRunner.query(
      "ALTER TABLE `pedido` ADD CONSTRAINT `chk_pedido_mesa_segun_tipo` CHECK ((`tipo_pedido` = 'Mesa' AND `id_mesa` IS NOT NULL) OR (`tipo_pedido` = 'Para Llevar' AND `id_mesa` IS NULL))",
    );
    await queryRunner.query(
      "ALTER TABLE `pedido` ADD CONSTRAINT `chk_pedido_estado` CHECK (`estado_pedido` IN ('Abierto', 'Pagado', 'Cancelado'))",
    );
    await queryRunner.query(
      "ALTER TABLE `pedido` ADD CONSTRAINT `chk_pedido_tipo` CHECK (`tipo_pedido` IN ('Mesa', 'Para Llevar'))",
    );
    await queryRunner.query(
      'ALTER TABLE `venta` ADD CONSTRAINT `chk_venta_total` CHECK (`total_pagado` = `subtotal_neto` + `monto_iva` + `propina`)',
    );
    await queryRunner.query(
      'ALTER TABLE `venta` ADD CONSTRAINT `chk_venta_montos` CHECK (`subtotal_neto` >= 0 AND `monto_iva` >= 0 AND `propina` >= 0)',
    );
    await queryRunner.query('ALTER TABLE `pago` ADD CONSTRAINT `chk_pago_monto` CHECK (`monto` > 0)');
    await queryRunner.query(
      "ALTER TABLE `pago` ADD CONSTRAINT `chk_pago_metodo` CHECK (`metodo_pago` IN ('Efectivo', 'Débito', 'Crédito'))",
    );
    await queryRunner.query(
      'ALTER TABLE `caja` ADD CONSTRAINT `chk_caja_saldos` CHECK (`saldo_inicial` >= 0 AND (`saldo_contado` IS NULL OR `saldo_contado` >= 0))',
    );
    await queryRunner.query(
      "ALTER TABLE `caja` ADD CONSTRAINT `chk_caja_estado` CHECK (`estado` IN ('Abierta', 'Cerrada'))",
    );
    await queryRunner.query(
      "ALTER TABLE `caja` ADD CONSTRAINT `chk_caja_turno` CHECK (`turno` IN ('Mañana', 'Tarde', 'Noche'))",
    );
    await queryRunner.query(
      "ALTER TABLE `conteo_fisico` ADD CONSTRAINT `chk_conteo_estado` CHECK (`estado` IN ('Pendiente', 'Ajustado', 'Descartado', 'Sin Diferencia'))",
    );
    await queryRunner.query(
      'ALTER TABLE `conteo_fisico` ADD CONSTRAINT `chk_conteo_diferencia` CHECK (`diferencia` = `cantidad_contada` - `stock_sistema`)',
    );
    await queryRunner.query(
      'ALTER TABLE `conteo_fisico` ADD CONSTRAINT `chk_conteo_contada` CHECK (`cantidad_contada` >= 0)',
    );
    await queryRunner.query(
      "ALTER TABLE `trabajo_impresion` ADD CONSTRAINT `chk_impresion_estado` CHECK (`estado` IN ('Pendiente', 'Impreso', 'Error'))",
    );
    await queryRunner.query(
      "ALTER TABLE `trabajo_impresion` ADD CONSTRAINT `chk_impresion_destino` CHECK (`destino` IN ('Cocina', 'Barra'))",
    );
    await queryRunner.query(
      "ALTER TABLE `trabajo_impresion` ADD CONSTRAINT `chk_impresion_tipo` CHECK (`tipo` IN ('Comanda', 'Anulación'))",
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE `trabajo_impresion` DROP CHECK `chk_impresion_tipo`');
    await queryRunner.query('ALTER TABLE `trabajo_impresion` DROP CHECK `chk_impresion_destino`');
    await queryRunner.query('ALTER TABLE `trabajo_impresion` DROP CHECK `chk_impresion_estado`');
    await queryRunner.query('ALTER TABLE `conteo_fisico` DROP CHECK `chk_conteo_contada`');
    await queryRunner.query('ALTER TABLE `conteo_fisico` DROP CHECK `chk_conteo_diferencia`');
    await queryRunner.query('ALTER TABLE `conteo_fisico` DROP CHECK `chk_conteo_estado`');
    await queryRunner.query('ALTER TABLE `caja` DROP CHECK `chk_caja_turno`');
    await queryRunner.query('ALTER TABLE `caja` DROP CHECK `chk_caja_estado`');
    await queryRunner.query('ALTER TABLE `caja` DROP CHECK `chk_caja_saldos`');
    await queryRunner.query('ALTER TABLE `pago` DROP CHECK `chk_pago_metodo`');
    await queryRunner.query('ALTER TABLE `pago` DROP CHECK `chk_pago_monto`');
    await queryRunner.query('ALTER TABLE `venta` DROP CHECK `chk_venta_montos`');
    await queryRunner.query('ALTER TABLE `venta` DROP CHECK `chk_venta_total`');
    await queryRunner.query('ALTER TABLE `pedido` DROP CHECK `chk_pedido_tipo`');
    await queryRunner.query('ALTER TABLE `pedido` DROP CHECK `chk_pedido_estado`');
    await queryRunner.query('ALTER TABLE `pedido` DROP CHECK `chk_pedido_mesa_segun_tipo`');
    await queryRunner.query('ALTER TABLE `pedido` DROP CHECK `chk_pedido_comensales`');
    await queryRunner.query('ALTER TABLE `pedido` DROP CHECK `chk_pedido_numero`');
    await queryRunner.query('ALTER TABLE `mesa` DROP CHECK `chk_mesa_capacidad`');
    await queryRunner.query('ALTER TABLE `mesa` DROP CHECK `chk_mesa_estado`');
    await queryRunner.query('ALTER TABLE `comanda` DROP CHECK `chk_comanda_destino`');
    await queryRunner.query('ALTER TABLE `comanda` DROP CHECK `chk_comanda_estado`');
    await queryRunner.query('ALTER TABLE `detalle_pedido` DROP CHECK `chk_detalle_cantidad`');
    await queryRunner.query('ALTER TABLE `detalle_pedido` DROP CHECK `chk_detalle_precio`');
    await queryRunner.query('ALTER TABLE `detalle_pedido` DROP CHECK `chk_detalle_estado`');
    await queryRunner.query('ALTER TABLE `producto_menu` DROP CHECK `chk_producto_precio`');
    await queryRunner.query('ALTER TABLE `producto_menu` DROP CHECK `chk_producto_stock_minimo`');
    await queryRunner.query('ALTER TABLE `producto_menu` DROP CHECK `chk_producto_stock_minimo_si_controla`');
    await queryRunner.query('ALTER TABLE `inventario_lote` DROP CHECK `chk_lote_cantidad_inicial`');
    await queryRunner.query('ALTER TABLE `inventario_lote` DROP CHECK `chk_lote_stock`');
    await queryRunner.query('ALTER TABLE `inventario_lote` DROP CHECK `chk_lote_costo`');
    await queryRunner.query('ALTER TABLE `inventario_lote` DROP CHECK `chk_lote_vencimiento`');
    await queryRunner.query('ALTER TABLE `movimiento_inventario` DROP CHECK `chk_movinv_tipo`');
    await queryRunner.query('ALTER TABLE `movimiento_inventario` DROP CHECK `chk_movinv_cantidad`');
    await queryRunner.query('ALTER TABLE `movimiento_inventario` DROP CHECK `chk_movinv_motivo_merma`');
    await queryRunner.query('ALTER TABLE `movimiento_inventario` DROP CHECK `chk_movinv_detalle_venta`');
    await queryRunner.query('ALTER TABLE `categoria` DROP CHECK `chk_categoria_impresora`');
    await queryRunner.query('ALTER TABLE `movimiento_caja` DROP CHECK `chk_movcaja_tipo`');
    await queryRunner.query('ALTER TABLE `movimiento_caja` DROP CHECK `chk_movcaja_monto`');
  }
}
