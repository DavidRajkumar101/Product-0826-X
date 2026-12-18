import { execFileSync } from 'node:child_process';
import path from 'node:path';
import pg from 'pg';

const name = 'nego_rust_sandbox';
const adminUrl = process.env.POSTGRES_ADMIN_URL || 'postgres://postgres@127.0.0.1:5433/postgres';
const databaseUrl = `postgres://nego:nego@127.0.0.1:5433/${name}`;
const root = path.resolve(process.cwd(), '../..');
const admin = new pg.Client(adminUrl);
await admin.connect();
try {
  await admin.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1', [name]);
  await admin.query(`DROP DATABASE IF EXISTS ${name}`);
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.query(`ALTER DATABASE ${name} OWNER TO nego`);
} finally {
  await admin.end();
}
const sandboxAdmin = new pg.Client(databaseUrl.replace('nego:nego', 'postgres'));
await sandboxAdmin.connect();
try {
  await sandboxAdmin.query('CREATE EXTENSION IF NOT EXISTS cube');
  await sandboxAdmin.query('CREATE EXTENSION IF NOT EXISTS earthdistance');
  await sandboxAdmin.query('CREATE EXTENSION IF NOT EXISTS pgcrypto');
} finally {
  await sandboxAdmin.end();
}
for (const script of ['db:migrate', 'db:seed']) {
  execFileSync('npm', ['run', script], {
    cwd: root,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
}
console.log(JSON.stringify({ sandbox: name, databaseUrl }));
