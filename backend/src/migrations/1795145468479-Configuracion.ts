import { MigrationInterface, QueryRunner } from 'typeorm';

export class Configuracion1795145468479 implements MigrationInterface {
  name = 'Configuracion1795145468479';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE \`configuracion\` (\`clave\` varchar(50) NOT NULL, \`valor\` varchar(200) NOT NULL, PRIMARY KEY (\`clave\`)) ENGINE=InnoDB`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE \`configuracion\``);
  }
}
