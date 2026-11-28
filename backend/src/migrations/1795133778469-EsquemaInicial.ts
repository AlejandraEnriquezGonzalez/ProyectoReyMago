import { MigrationInterface, QueryRunner } from 'typeorm';

export class EsquemaInicial1795133778469 implements MigrationInterface {
  name = 'EsquemaInicial1795133778469';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const db = queryRunner.connection.options.database as string;
    await queryRunner.query(
      `CREATE TABLE \`movimiento_caja\` (\`id_movimiento\` int NOT NULL AUTO_INCREMENT, \`id_caja\` int NOT NULL, \`tipo\` varchar(20) NOT NULL, \`monto\` int NOT NULL, \`motivo\` varchar(200) NULL, \`fecha_hora\` datetime NOT NULL, PRIMARY KEY (\`id_movimiento\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`categoria\` (\`id_categoria\` int NOT NULL AUTO_INCREMENT, \`nombre_categoria\` varchar(40) NOT NULL, \`impresora_destino\` varchar(10) NOT NULL, UNIQUE INDEX \`IDX_a0549fb07a4c7e3cd880c6c8ae\` (\`nombre_categoria\`), PRIMARY KEY (\`id_categoria\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`rol\` (\`id_rol\` int NOT NULL AUTO_INCREMENT, \`nombre_rol\` varchar(30) NOT NULL, UNIQUE INDEX \`IDX_25cd1dbb608db5a46969d902f5\` (\`nombre_rol\`), PRIMARY KEY (\`id_rol\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`usuario\` (\`id_usuario\` int NOT NULL AUTO_INCREMENT, \`id_rol\` int NOT NULL, \`rut\` varchar(12) NOT NULL, \`nombre\` varchar(60) NOT NULL, \`email\` varchar(80) NOT NULL, \`contrasena\` varchar(255) NOT NULL, \`estado\` tinyint NOT NULL DEFAULT 1, UNIQUE INDEX \`IDX_4522169c9ccd7b43dd90ff3cb8\` (\`rut\`), UNIQUE INDEX \`IDX_2863682842e688ca198eb25c12\` (\`email\`), PRIMARY KEY (\`id_usuario\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`movimiento_inventario\` (\`id_movimiento\` int NOT NULL AUTO_INCREMENT, \`id_lote\` int NOT NULL, \`id_detalle_pedido\` int NULL, \`id_usuario\` int NOT NULL, \`tipo_movimiento\` varchar(10) NOT NULL, \`motivo\` varchar(100) NULL, \`cantidad\` int NOT NULL, \`fecha_hora\` datetime NOT NULL, \`observacion\` varchar(200) NULL, INDEX \`idx_movimiento_fecha\` (\`fecha_hora\`), UNIQUE INDEX \`uq_movimiento_venta_lote\` (\`id_detalle_pedido\`, \`id_lote\`), PRIMARY KEY (\`id_movimiento\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`proveedor\` (\`id_proveedor\` int NOT NULL AUTO_INCREMENT, \`nombre_proveedor\` varchar(60) NOT NULL, UNIQUE INDEX \`IDX_080dbe5ab76e69daca51e755e2\` (\`nombre_proveedor\`), PRIMARY KEY (\`id_proveedor\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`inventario_lote\` (\`id_lote\` int NOT NULL AUTO_INCREMENT, \`id_producto\` int NOT NULL, \`id_proveedor\` int NOT NULL, \`nro_documento_compra\` varchar(30) NULL, \`cantidad_inicial\` int NOT NULL, \`stock_actual\` int NOT NULL, \`costo_unitario\` int NOT NULL, \`fecha_ingreso\` datetime NOT NULL, \`fecha_vencimiento\` date NULL, INDEX \`idx_lote_fefo\` (\`id_producto\`, \`fecha_vencimiento\`, \`id_lote\`), PRIMARY KEY (\`id_lote\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`producto_menu\` (\`id_producto\` int NOT NULL AUTO_INCREMENT, \`nombre\` varchar(60) NOT NULL, \`id_categoria\` int NOT NULL, \`precio_venta\` int NOT NULL, \`controla_inventario\` tinyint NOT NULL DEFAULT 0, \`stock_minimo\` int NULL, \`disponibilidad\` tinyint NOT NULL DEFAULT 1, UNIQUE INDEX \`IDX_6ee353d3641902dc16318dc280\` (\`nombre\`), PRIMARY KEY (\`id_producto\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`detalle_pedido\` (\`id_detalle_pedido\` int NOT NULL AUTO_INCREMENT, \`id_comanda\` int NOT NULL, \`id_producto\` int NOT NULL, \`cantidad\` int NOT NULL, \`precio_unitario_cobrado\` int NOT NULL, \`estado\` varchar(10) NOT NULL DEFAULT 'Activo', PRIMARY KEY (\`id_detalle_pedido\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`comanda\` (\`id_comanda\` int NOT NULL AUTO_INCREMENT, \`id_pedido\` int NOT NULL, \`destino\` varchar(10) NOT NULL, \`estado_preparacion\` varchar(20) NOT NULL DEFAULT 'En Preparación', \`fecha_hora_envio\` datetime NOT NULL, \`observacion\` varchar(200) NULL, INDEX \`idx_comanda_fifo\` (\`destino\`, \`estado_preparacion\`, \`fecha_hora_envio\`), PRIMARY KEY (\`id_comanda\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`mesa\` (\`id_mesa\` int NOT NULL, \`ubicacion\` varchar(40) NOT NULL, \`capacidad_personas\` int NOT NULL, \`estado\` varchar(20) NOT NULL DEFAULT 'Disponible', \`id_usuario\` int NULL, PRIMARY KEY (\`id_mesa\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`pedido\` (\`id_pedido\` int NOT NULL AUTO_INCREMENT, \`numero_pedido\` int NOT NULL, \`tipo_pedido\` varchar(15) NOT NULL, \`id_mesa\` int NULL, \`id_usuario\` int NOT NULL, \`cantidad_comensales\` int NULL, \`estado_pedido\` varchar(20) NOT NULL DEFAULT 'Abierto', \`fecha_hora_apertura\` datetime NOT NULL, \`fecha_hora_cierre\` datetime NULL, \`fecha_operacion\` date AS (cast(\`fecha_hora_apertura\` as date)) STORED NOT NULL, UNIQUE INDEX \`uq_pedido_numero_diario\` (\`fecha_operacion\`, \`numero_pedido\`), PRIMARY KEY (\`id_pedido\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `INSERT INTO \`typeorm_metadata\`(\`database\`, \`schema\`, \`table\`, \`type\`, \`name\`, \`value\`) VALUES (DEFAULT, ?, ?, ?, ?, ?)`,
      [db, 'pedido', 'GENERATED_COLUMN', 'fecha_operacion', 'cast(`fecha_hora_apertura` as date)'],
    );
    await queryRunner.query(
      `CREATE TABLE \`venta\` (\`id_venta\` int NOT NULL AUTO_INCREMENT, \`id_pedido\` int NOT NULL, \`subtotal_neto\` int NOT NULL, \`monto_iva\` int NOT NULL, \`propina\` int NOT NULL DEFAULT '0', \`total_pagado\` int NOT NULL, \`fecha_hora_pago\` datetime NOT NULL, UNIQUE INDEX \`REL_0a6dab0743405a056cb88175a6\` (\`id_pedido\`), PRIMARY KEY (\`id_venta\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`pago\` (\`id_pago\` int NOT NULL AUTO_INCREMENT, \`id_venta\` int NOT NULL, \`id_caja\` int NOT NULL, \`metodo_pago\` varchar(10) NOT NULL, \`monto\` int NOT NULL, PRIMARY KEY (\`id_pago\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`caja\` (\`id_caja\` int NOT NULL AUTO_INCREMENT, \`id_usuario\` int NOT NULL, \`turno\` varchar(10) NOT NULL, \`estado\` varchar(10) NOT NULL DEFAULT 'Abierta', \`saldo_inicial\` int NOT NULL, \`saldo_contado\` int NULL, \`fecha_hora\` datetime NOT NULL, \`fecha_hora_cierre\` datetime NULL, \`caja_abierta_unica\` tinyint AS ((case when \`estado\` = 'Abierta' then 1 else null end)) STORED NULL, UNIQUE INDEX \`IDX_8e40fccff6eacc46cdb78cfc8c\` (\`caja_abierta_unica\`), PRIMARY KEY (\`id_caja\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `INSERT INTO \`typeorm_metadata\`(\`database\`, \`schema\`, \`table\`, \`type\`, \`name\`, \`value\`) VALUES (DEFAULT, ?, ?, ?, ?, ?)`,
      [
        db,
        'caja',
        'GENERATED_COLUMN',
        'caja_abierta_unica',
        "(case when `estado` = 'Abierta' then 1 else null end)",
      ],
    );
    await queryRunner.query(
      `CREATE TABLE \`conteo_fisico\` (\`id_conteo\` int NOT NULL AUTO_INCREMENT, \`id_lote\` int NOT NULL, \`id_usuario\` int NOT NULL, \`fecha_hora\` datetime NOT NULL, \`stock_sistema\` int NOT NULL, \`cantidad_contada\` int NOT NULL, \`diferencia\` int NOT NULL, \`estado\` varchar(15) NOT NULL DEFAULT 'Pendiente', \`id_movimiento_ajuste\` int NULL, PRIMARY KEY (\`id_conteo\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`trabajo_impresion\` (\`id_trabajo\` int NOT NULL AUTO_INCREMENT, \`id_comanda\` int NOT NULL, \`tipo\` varchar(10) NOT NULL, \`destino\` varchar(10) NOT NULL, \`contenido\` json NOT NULL, \`estado\` varchar(10) NOT NULL DEFAULT 'Pendiente', \`intentos\` int NOT NULL DEFAULT '0', \`ultimo_error\` varchar(255) NULL, \`fecha_creacion\` datetime NOT NULL, \`fecha_impresion\` datetime NULL, INDEX \`idx_impresion_cola\` (\`estado\`, \`fecha_creacion\`), PRIMARY KEY (\`id_trabajo\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `ALTER TABLE \`movimiento_caja\` ADD CONSTRAINT \`FK_7c35501aa35b13ce1906682dcb3\` FOREIGN KEY (\`id_caja\`) REFERENCES \`caja\`(\`id_caja\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`usuario\` ADD CONSTRAINT \`FK_3628e9894c4b014d61a01cb21dd\` FOREIGN KEY (\`id_rol\`) REFERENCES \`rol\`(\`id_rol\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`movimiento_inventario\` ADD CONSTRAINT \`FK_5802b9dde80ffe8e7e41e6d85cc\` FOREIGN KEY (\`id_lote\`) REFERENCES \`inventario_lote\`(\`id_lote\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`movimiento_inventario\` ADD CONSTRAINT \`FK_a065ad9934de41503241f43ad4b\` FOREIGN KEY (\`id_detalle_pedido\`) REFERENCES \`detalle_pedido\`(\`id_detalle_pedido\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`movimiento_inventario\` ADD CONSTRAINT \`FK_78c80989374bb530490bb60eb37\` FOREIGN KEY (\`id_usuario\`) REFERENCES \`usuario\`(\`id_usuario\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`inventario_lote\` ADD CONSTRAINT \`FK_b9144feb5e209f24ce9bf1e68b7\` FOREIGN KEY (\`id_producto\`) REFERENCES \`producto_menu\`(\`id_producto\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`inventario_lote\` ADD CONSTRAINT \`FK_0715fa3c31a3c1679355af87e39\` FOREIGN KEY (\`id_proveedor\`) REFERENCES \`proveedor\`(\`id_proveedor\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`producto_menu\` ADD CONSTRAINT \`FK_3d50f02ae29b372733ed2394c2c\` FOREIGN KEY (\`id_categoria\`) REFERENCES \`categoria\`(\`id_categoria\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`detalle_pedido\` ADD CONSTRAINT \`FK_8303e07d1c8b3cac48b915be9bb\` FOREIGN KEY (\`id_comanda\`) REFERENCES \`comanda\`(\`id_comanda\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`detalle_pedido\` ADD CONSTRAINT \`FK_1e7d99f4f8c18bbcd15fc0fbe9b\` FOREIGN KEY (\`id_producto\`) REFERENCES \`producto_menu\`(\`id_producto\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`comanda\` ADD CONSTRAINT \`FK_f9f736077d1a559d67616418a73\` FOREIGN KEY (\`id_pedido\`) REFERENCES \`pedido\`(\`id_pedido\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`mesa\` ADD CONSTRAINT \`FK_a2ff21950d353bcb17a620a11fe\` FOREIGN KEY (\`id_usuario\`) REFERENCES \`usuario\`(\`id_usuario\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`pedido\` ADD CONSTRAINT \`FK_940779eb5f4462bf3819c025260\` FOREIGN KEY (\`id_mesa\`) REFERENCES \`mesa\`(\`id_mesa\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`pedido\` ADD CONSTRAINT \`FK_512f2a53c873366a90180938ee5\` FOREIGN KEY (\`id_usuario\`) REFERENCES \`usuario\`(\`id_usuario\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`venta\` ADD CONSTRAINT \`FK_0a6dab0743405a056cb88175a6c\` FOREIGN KEY (\`id_pedido\`) REFERENCES \`pedido\`(\`id_pedido\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`pago\` ADD CONSTRAINT \`FK_08566b30a4951f806a4d89d35cc\` FOREIGN KEY (\`id_venta\`) REFERENCES \`venta\`(\`id_venta\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`pago\` ADD CONSTRAINT \`FK_5a655ddbc691ea4bdb60ab77044\` FOREIGN KEY (\`id_caja\`) REFERENCES \`caja\`(\`id_caja\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`caja\` ADD CONSTRAINT \`FK_a2be356f39d7dcf40ac5a270d0f\` FOREIGN KEY (\`id_usuario\`) REFERENCES \`usuario\`(\`id_usuario\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`conteo_fisico\` ADD CONSTRAINT \`FK_c7d52c0950530ae5dcca18b64e3\` FOREIGN KEY (\`id_lote\`) REFERENCES \`inventario_lote\`(\`id_lote\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`conteo_fisico\` ADD CONSTRAINT \`FK_e91084f71b9390f71890e9971f3\` FOREIGN KEY (\`id_usuario\`) REFERENCES \`usuario\`(\`id_usuario\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`conteo_fisico\` ADD CONSTRAINT \`FK_547566b0bf399fd9493b63a92c5\` FOREIGN KEY (\`id_movimiento_ajuste\`) REFERENCES \`movimiento_inventario\`(\`id_movimiento\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`trabajo_impresion\` ADD CONSTRAINT \`FK_5f9e610eeabb16f6e9c190e00bb\` FOREIGN KEY (\`id_comanda\`) REFERENCES \`comanda\`(\`id_comanda\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const db = queryRunner.connection.options.database as string;
    await queryRunner.query(
      `ALTER TABLE \`trabajo_impresion\` DROP FOREIGN KEY \`FK_5f9e610eeabb16f6e9c190e00bb\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`conteo_fisico\` DROP FOREIGN KEY \`FK_547566b0bf399fd9493b63a92c5\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`conteo_fisico\` DROP FOREIGN KEY \`FK_e91084f71b9390f71890e9971f3\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`conteo_fisico\` DROP FOREIGN KEY \`FK_c7d52c0950530ae5dcca18b64e3\``,
    );
    await queryRunner.query(`ALTER TABLE \`caja\` DROP FOREIGN KEY \`FK_a2be356f39d7dcf40ac5a270d0f\``);
    await queryRunner.query(`ALTER TABLE \`pago\` DROP FOREIGN KEY \`FK_5a655ddbc691ea4bdb60ab77044\``);
    await queryRunner.query(`ALTER TABLE \`pago\` DROP FOREIGN KEY \`FK_08566b30a4951f806a4d89d35cc\``);
    await queryRunner.query(`ALTER TABLE \`venta\` DROP FOREIGN KEY \`FK_0a6dab0743405a056cb88175a6c\``);
    await queryRunner.query(`ALTER TABLE \`pedido\` DROP FOREIGN KEY \`FK_512f2a53c873366a90180938ee5\``);
    await queryRunner.query(`ALTER TABLE \`pedido\` DROP FOREIGN KEY \`FK_940779eb5f4462bf3819c025260\``);
    await queryRunner.query(`ALTER TABLE \`mesa\` DROP FOREIGN KEY \`FK_a2ff21950d353bcb17a620a11fe\``);
    await queryRunner.query(`ALTER TABLE \`comanda\` DROP FOREIGN KEY \`FK_f9f736077d1a559d67616418a73\``);
    await queryRunner.query(
      `ALTER TABLE \`detalle_pedido\` DROP FOREIGN KEY \`FK_1e7d99f4f8c18bbcd15fc0fbe9b\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`detalle_pedido\` DROP FOREIGN KEY \`FK_8303e07d1c8b3cac48b915be9bb\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`producto_menu\` DROP FOREIGN KEY \`FK_3d50f02ae29b372733ed2394c2c\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`inventario_lote\` DROP FOREIGN KEY \`FK_0715fa3c31a3c1679355af87e39\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`inventario_lote\` DROP FOREIGN KEY \`FK_b9144feb5e209f24ce9bf1e68b7\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`movimiento_inventario\` DROP FOREIGN KEY \`FK_78c80989374bb530490bb60eb37\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`movimiento_inventario\` DROP FOREIGN KEY \`FK_a065ad9934de41503241f43ad4b\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`movimiento_inventario\` DROP FOREIGN KEY \`FK_5802b9dde80ffe8e7e41e6d85cc\``,
    );
    await queryRunner.query(`ALTER TABLE \`usuario\` DROP FOREIGN KEY \`FK_3628e9894c4b014d61a01cb21dd\``);
    await queryRunner.query(
      `ALTER TABLE \`movimiento_caja\` DROP FOREIGN KEY \`FK_7c35501aa35b13ce1906682dcb3\``,
    );
    await queryRunner.query(`DROP INDEX \`idx_impresion_cola\` ON \`trabajo_impresion\``);
    await queryRunner.query(`DROP TABLE \`trabajo_impresion\``);
    await queryRunner.query(`DROP TABLE \`conteo_fisico\``);
    await queryRunner.query(
      `DELETE FROM \`typeorm_metadata\` WHERE \`type\` = ? AND \`name\` = ? AND \`schema\` = ? AND \`table\` = ?`,
      ['GENERATED_COLUMN', 'caja_abierta_unica', db, 'caja'],
    );
    await queryRunner.query(`DROP INDEX \`IDX_8e40fccff6eacc46cdb78cfc8c\` ON \`caja\``);
    await queryRunner.query(`DROP TABLE \`caja\``);
    await queryRunner.query(`DROP TABLE \`pago\``);
    await queryRunner.query(`DROP INDEX \`REL_0a6dab0743405a056cb88175a6\` ON \`venta\``);
    await queryRunner.query(`DROP TABLE \`venta\``);
    await queryRunner.query(
      `DELETE FROM \`typeorm_metadata\` WHERE \`type\` = ? AND \`name\` = ? AND \`schema\` = ? AND \`table\` = ?`,
      ['GENERATED_COLUMN', 'fecha_operacion', db, 'pedido'],
    );
    await queryRunner.query(`DROP INDEX \`uq_pedido_numero_diario\` ON \`pedido\``);
    await queryRunner.query(`DROP TABLE \`pedido\``);
    await queryRunner.query(`DROP TABLE \`mesa\``);
    await queryRunner.query(`DROP INDEX \`idx_comanda_fifo\` ON \`comanda\``);
    await queryRunner.query(`DROP TABLE \`comanda\``);
    await queryRunner.query(`DROP TABLE \`detalle_pedido\``);
    await queryRunner.query(`DROP INDEX \`IDX_6ee353d3641902dc16318dc280\` ON \`producto_menu\``);
    await queryRunner.query(`DROP TABLE \`producto_menu\``);
    await queryRunner.query(`DROP INDEX \`idx_lote_fefo\` ON \`inventario_lote\``);
    await queryRunner.query(`DROP TABLE \`inventario_lote\``);
    await queryRunner.query(`DROP INDEX \`IDX_080dbe5ab76e69daca51e755e2\` ON \`proveedor\``);
    await queryRunner.query(`DROP TABLE \`proveedor\``);
    await queryRunner.query(`DROP INDEX \`uq_movimiento_venta_lote\` ON \`movimiento_inventario\``);
    await queryRunner.query(`DROP INDEX \`idx_movimiento_fecha\` ON \`movimiento_inventario\``);
    await queryRunner.query(`DROP TABLE \`movimiento_inventario\``);
    await queryRunner.query(`DROP INDEX \`IDX_2863682842e688ca198eb25c12\` ON \`usuario\``);
    await queryRunner.query(`DROP INDEX \`IDX_4522169c9ccd7b43dd90ff3cb8\` ON \`usuario\``);
    await queryRunner.query(`DROP TABLE \`usuario\``);
    await queryRunner.query(`DROP INDEX \`IDX_25cd1dbb608db5a46969d902f5\` ON \`rol\``);
    await queryRunner.query(`DROP TABLE \`rol\``);
    await queryRunner.query(`DROP INDEX \`IDX_a0549fb07a4c7e3cd880c6c8ae\` ON \`categoria\``);
    await queryRunner.query(`DROP TABLE \`categoria\``);
    await queryRunner.query(`DROP TABLE \`movimiento_caja\``);
  }
}
