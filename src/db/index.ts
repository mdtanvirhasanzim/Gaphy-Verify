import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const rawPort = process.env['SQL_PORT'];
    const parsedPort = rawPort ? Number(rawPort) : undefined;
    const isServerless = Boolean(process.env['VERCEL']);

    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      port: parsedPort && Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : undefined,
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      ssl: process.env['SQL_SSL'] === 'true' ? { rejectUnauthorized: true } : false,
      max: isServerless ? 3 : 10,
      idleTimeoutMillis: isServerless ? 10000 : 30000,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
