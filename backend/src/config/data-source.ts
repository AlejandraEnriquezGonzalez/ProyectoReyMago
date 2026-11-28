import 'reflect-metadata';
import path from 'node:path';
import { DataSource } from 'typeorm';
import { env } from './env';
import { SnakeNamingStrategy } from './naming-strategy';
import { ENTIDADES } from '../entities';

export const AppDataSource = new DataSource({
  type: 'mysql',
  host: env.DB_HOST,
  port: env.DB_PORT,
  username: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  timezone: 'local', // guarda la hora local de America/Santiago
  charset: 'utf8mb4',
  namingStrategy: new SnakeNamingStrategy(),
  synchronize: false, // el esquema solo cambia mediante migraciones
  logging: env.NODE_ENV === 'test' ? false : env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  entities: ENTIDADES,
  migrations: [path.join(__dirname, '../migrations/*.{ts,js}')],
});
