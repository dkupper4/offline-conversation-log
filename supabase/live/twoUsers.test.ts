import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, expect, it } from 'vitest';

// Each run leaves two anonymous users and one made-up entry in the project.
// Supabase allows 30 anonymous sign-ins an hour from one address by default.
const id = randomUUID();
const fields = { person_name: 'Live Test Example', met_on: '2027-01-05', notes: 'Private to A' };
let userA: SupabaseClient;
let userB: SupabaseClient;
let signedOut: SupabaseClient;

function client() {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('Copy .env.example to .env.local and fill it in first');
  if (!key.startsWith('sb_publishable_')) throw new Error('Use the publishable key, not a secret');
  return createClient(url, key, { auth: { persistSession: false } });
}

async function signIn() {
  const supabase = client();
  const { error } = await supabase.auth.signInAnonymously();
  if (error) throw error;
  return supabase;
}

const save = (as: SupabaseClient, base: number, change: object) =>
  as.rpc('save_change', {
    p_change_id: randomUUID(),
    p_conversation_id: id,
    p_base_version: base,
    p_fields: change,
  });

beforeAll(async () => {
  signedOut = client();
  [userA, userB] = await Promise.all([signIn(), signIn()]);
  const { error } = await save(userA, 0, fields);
  if (error) throw error;
});

it('lets user A read their own entry', async () => {
  const { data, error } = await userA.from('conversations').select('notes, version').eq('id', id);
  expect(error).toBeNull();
  expect(data).toEqual([{ notes: 'Private to A', version: 1 }]);
});

it('hides user A’s entry from user B', async () => {
  const { data, error } = await userB.from('conversations').select('*').eq('id', id);
  expect(error).toBeNull();
  expect(data).toEqual([]);
});

it('stops user B changing user A’s entry', async () => {
  const direct = await userB
    .from('conversations')
    .update({ notes: 'Stolen' })
    .eq('id', id)
    .select('id');
  expect(direct.error).toBeNull();
  expect(direct.data).toEqual([]);
  expect((await save(userB, 1, { notes: 'Stolen' })).error).not.toBeNull();

  const { data } = await userA.from('conversations').select('notes').eq('id', id).single();
  expect(data).toEqual({ notes: 'Private to A' });
});

it('gives signed-out visitors nothing', async () => {
  const { data, error } = await signedOut.from('conversations').select('*');
  expect(data).toBeNull();
  expect(error?.code).toBe('42501');
});
