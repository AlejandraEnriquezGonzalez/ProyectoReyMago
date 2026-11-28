import { MigrationInterface, QueryRunner } from 'typeorm';

export class PedidoVinculadoCaja1795138637702 implements MigrationInterface {
  name = 'PedidoVinculadoCaja1795138637702';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE \`pedido\` ADD \`vinculado_caja\` tinyint NOT NULL DEFAULT 0`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE \`pedido\` DROP COLUMN \`vinculado_caja\``);
  }
}
