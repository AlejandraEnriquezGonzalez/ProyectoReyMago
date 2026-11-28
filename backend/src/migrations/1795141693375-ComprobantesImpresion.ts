import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * La cola de impresión admite comprobantes internos de venta (RF-07):
 * - id_venta (FK) e id_comanda pasa a ser opcional: un trabajo es de una comanda o de una venta.
 * - tipo admite 'Comprobante' (VARCHAR(15)).
 *
 * Escrita a mano: TypeORM genera DROP COLUMN + ADD COLUMN para ampliar `tipo`, lo que borraría
 * los datos existentes. Aquí se usa MODIFY, que conserva los datos.
 */
export class ComprobantesImpresion1795141693375 implements MigrationInterface {
  name = 'ComprobantesImpresion1795141693375';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE `trabajo_impresion` DROP CHECK `chk_impresion_tipo`');
    await queryRunner.query('ALTER TABLE `trabajo_impresion` MODIFY `tipo` varchar(15) NOT NULL');
    await queryRunner.query(
      'ALTER TABLE `trabajo_impresion` DROP FOREIGN KEY `FK_5f9e610eeabb16f6e9c190e00bb`',
    );
    await queryRunner.query('ALTER TABLE `trabajo_impresion` MODIFY `id_comanda` int NULL');
    await queryRunner.query(
      'ALTER TABLE `trabajo_impresion` ADD CONSTRAINT `FK_5f9e610eeabb16f6e9c190e00bb` FOREIGN KEY (`id_comanda`) REFERENCES `comanda`(`id_comanda`) ON DELETE RESTRICT ON UPDATE NO ACTION',
    );
    await queryRunner.query('ALTER TABLE `trabajo_impresion` ADD `id_venta` int NULL');
    await queryRunner.query(
      'ALTER TABLE `trabajo_impresion` ADD CONSTRAINT `FK_cd24ccb79d643eee6e981e8731f` FOREIGN KEY (`id_venta`) REFERENCES `venta`(`id_venta`) ON DELETE RESTRICT ON UPDATE NO ACTION',
    );
    await queryRunner.query(
      "ALTER TABLE `trabajo_impresion` ADD CONSTRAINT `chk_impresion_tipo` CHECK (`tipo` IN ('Comanda', 'Anulación', 'Comprobante'))",
    );
    await queryRunner.query(
      "ALTER TABLE `trabajo_impresion` ADD CONSTRAINT `chk_impresion_origen` CHECK ((`tipo` = 'Comprobante' AND `id_venta` IS NOT NULL AND `id_comanda` IS NULL) OR (`tipo` <> 'Comprobante' AND `id_comanda` IS NOT NULL AND `id_venta` IS NULL))",
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE `trabajo_impresion` DROP CHECK `chk_impresion_origen`');
    await queryRunner.query('ALTER TABLE `trabajo_impresion` DROP CHECK `chk_impresion_tipo`');
    // Los comprobantes no caben en el esquema anterior.
    await queryRunner.query("DELETE FROM `trabajo_impresion` WHERE `tipo` = 'Comprobante'");
    await queryRunner.query(
      'ALTER TABLE `trabajo_impresion` DROP FOREIGN KEY `FK_cd24ccb79d643eee6e981e8731f`',
    );
    await queryRunner.query('ALTER TABLE `trabajo_impresion` DROP COLUMN `id_venta`');
    await queryRunner.query(
      'ALTER TABLE `trabajo_impresion` DROP FOREIGN KEY `FK_5f9e610eeabb16f6e9c190e00bb`',
    );
    await queryRunner.query('ALTER TABLE `trabajo_impresion` MODIFY `id_comanda` int NOT NULL');
    await queryRunner.query(
      'ALTER TABLE `trabajo_impresion` ADD CONSTRAINT `FK_5f9e610eeabb16f6e9c190e00bb` FOREIGN KEY (`id_comanda`) REFERENCES `comanda`(`id_comanda`) ON DELETE RESTRICT ON UPDATE NO ACTION',
    );
    await queryRunner.query('ALTER TABLE `trabajo_impresion` MODIFY `tipo` varchar(10) NOT NULL');
    await queryRunner.query(
      "ALTER TABLE `trabajo_impresion` ADD CONSTRAINT `chk_impresion_tipo` CHECK (`tipo` IN ('Comanda', 'Anulación'))",
    );
  }
}
