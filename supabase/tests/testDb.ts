import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

export const USER_A = '11111111-1111-4111-8111-111111111111';
export const USER_B = '22222222-2222-4222-8222-222222222222';

/**
 * A throwaway in-memory Postgres with just enough of Supabase copied in to run
 * the real migration. It starts with Supabase's older, wide-open default grants,
 * so the tests prove the migration takes them away.
 */
export async function createTestDb() {
  const pg = await PGlite.create();
  await pg.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    insert into auth.users values ('${USER_A}'), ('${USER_B}');
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public, auth to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  `);
  const migration = new URL('../migrations/20261229000000_conversation_log.sql', import.meta.url);
  await pg.exec(await readFile(migration, 'utf8'));
  return pg;
}

/** Runs one query the way the API would: as a signed-in user, or signed out. */
export async function runAs<T = Record<string, unknown>>(
  pg: PGlite,
  user: string | null,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return pg.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? '']);
    await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`);
    return (await tx.query<T>(sql, params)).rows;
  });
}
