import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('viewer permissions preserve CRM reads and editor writes, including upserts', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key, raw_app_meta_data jsonb);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema auth to authenticated;
      insert into auth.users values
        ('00000000-0000-4000-8000-000000000001', '{}'),
        ('00000000-0000-4000-8000-000000000002', '{"pipeline_read_only":true}');
    `);
    const tables = ['spaces', 'columns', 'leads', 'pipeline_offer_preview_leads', 'pipeline_offer_preview_versions'];
    for (const table of tables) {
      await db.exec(`
        create table public.${table} (id integer primary key, value text);
        grant select, insert, update, delete on public.${table} to anon, authenticated, service_role;
        insert into public.${table} values (1, 'original');
      `);
      if (table.startsWith('pipeline_offer_preview_')) {
        await db.exec(`
          alter table public.${table} enable row level security;
          create policy fixture_editor on public.${table} for all to authenticated using (true) with check (true);
        `);
      }
    }
    await db.exec(await readFile(new URL('../supabase/migrations/20261218113000_pipeline_read_only.sql', import.meta.url), 'utf8'));

    await db.exec("set role authenticated; set request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002'");
    for (const table of tables) {
      assert.deepEqual((await db.query(`select value from public.${table}`)).rows, [{ value: 'original' }]);
      await assert.rejects(db.query(`insert into public.${table} values (2, 'viewer')`), { code: '42501' });
      await assert.rejects(db.query(`insert into public.${table} values (1, 'viewer') on conflict (id) do update set value = excluded.value`), { code: '42501' });
      assert.equal((await db.query(`update public.${table} set value = 'viewer' returning id`)).rows.length, 0);
      assert.equal((await db.query(`delete from public.${table} returning id`)).rows.length, 0);
    }
    await db.exec("set request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001'");
    for (const table of tables) {
      await db.query(`insert into public.${table} values (1, 'editor') on conflict (id) do update set value = excluded.value`);
      assert.deepEqual((await db.query(`delete from public.${table} returning value`)).rows, [{ value: 'editor' }]);
    }
    await db.exec('reset role; set role anon; reset request.jwt.claim.sub');
    await assert.rejects(db.query("insert into public.leads values (2, 'anonymous')"), { code: '42501' });
    await db.exec('reset role; set role service_role');
    assert.deepEqual((await db.query("insert into public.leads values (3, 'service') returning value")).rows, [{ value: 'service' }]);
  } finally {
    await db.close();
  }
});
