// ORDEN DE DESPLIEGUE: entre «ejecutar la migración» y «desplegar la función» hay un momento en que conviven versiones distintas.
//   A) función ANTERIOR + base MIGRADA  → no debe romperse nada de lo que ya funcionaba (así funciona el sitio mientras despliegas).
//   B) función NUEVA + base SIN migrar  → debe responder con un mensaje claro («falta actualizar la base de datos»), no con un error misterioso.
//   TONOPOLY_INT=1 npx vitest run --config vitest.int.config.ts tests/integration/migration_compat.int.test.ts
import { afterAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { api, BASELINE_DIR, callApi, createUser, INT_ENABLED, REPO_DIR, type StackHandle } from './helpers/stack';
import { history } from './scenarios/bots_after';

const stacks: StackHandle[] = [];
afterAll(async () => { for (const s of stacks) await s.stop(); });
async function boot(name: string, functionsDir: string, migrationsDir: string) {
  const { startStack } = await import('../../scripts/stack/stack.mjs');
  const s = await startStack({ name, functionsDir, migrationsDir, env: { SITE_URL: 'https://example.test' } }); stacks.push(s); return s;
}

describe.skipIf(!INT_ENABLED)('compatibilidad de versiones durante el despliegue', () => {
  it('A) la función ANTERIOR con la base YA migrada sigue funcionando (sala, bots, inicio, jugadas, vencimientos)', async () => {
    const stack = await boot('compat-old-fn', `${BASELINE_DIR}/supabase/functions`, `${REPO_DIR}/supabase/migrations`);
    const host = await createUser(stack, 'Ana'); const guest = await createUser(stack, 'Beto');
    // sala de espera con bots (la función anterior los añade a su manera: sigue guardándolos bien)
    const lobby = await api(stack, host, { op: 'create', name: 'Ana' });
    for (const level of ['easy', 'normal', 'hard']) expect((await callApi(stack, host, { op: 'addBot', roomId: lobby.roomId, level })).status).toBe(200);
    expect((await stack.sql<{ n: number }>('select jsonb_array_length(bots) as n from public.rooms where id = $1', [lobby.roomId])).rows[0].n).toBe(3);
    // partida de dos personas: jugada normal + vencimiento de tiempo, ambos registrados con la restricción nueva
    const created = await api(stack, host, { op: 'create', name: 'Ana' }); const roomId = created.roomId as string;
    await api(stack, guest, { op: 'join', code: created.code, name: 'Beto' });
    await api(stack, host, { op: 'start', roomId });
    const st = (await stack.sql<{ state: any }>('select state from public.game_states where room_id = $1', [roomId])).rows[0].state;
    const actor = st.players[st.turn].id as string; const human = [host, guest].find((u) => u.id === actor)!; expect(human).toBeDefined();
    const r = await callApi(stack, human, { op: 'action', roomId, actionId: crypto.randomUUID(), action: { type: 'roll' } }); expect(r.status).toBe(200);
    let rows = await history(stack, roomId);
    expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ actor_type: 'human', user_id: human.id, actor_id: human.id, type: 'roll' }); // el disparador de compatibilidad rellenó actor_id
    await stack.sql(`update public.game_states set state = jsonb_set(state, '{timer,deadline}', to_jsonb(((extract(epoch from clock_timestamp()) * 1000)::bigint - 5000))) where room_id = $1`, [roomId]);
    const t = await callApi(stack, guest, { op: 'tick', roomId }); expect(t.status).toBe(200);
    rows = await history(stack, roomId);
    expect(rows.length).toBeGreaterThanOrEqual(2); expect(rows.every((x) => x.actor_type === 'human' && x.user_id !== null && x.actor_id === x.user_id)).toBe(true);
    expect(rows.some((x) => x.timeout === 'true')).toBe(true);
    // salir de una sala de espera
    expect((await callApi(stack, host, { op: 'leave', roomId: lobby.roomId })).status).toBe(200);
  }, 240_000);

  it('B) la función NUEVA con la base SIN migrar responde con un mensaje claro y no deja nada a medias', async () => {
    const old = mkdtempSync(path.join(tmpdir(), 'mig-old-')); // las migraciones anteriores a la de bots, por enlace simbólico
    for (const f of readdirSync(`${REPO_DIR}/supabase/migrations`).filter((x) => x.slice(0, 14) < '20261226000000').sort()) symlinkSync(`${REPO_DIR}/supabase/migrations/${f}`, path.join(old, f));
    const stack = await boot('compat-old-db', `${REPO_DIR}/supabase/functions`, old);
    const host = await createUser(stack, 'Ana');
    const created = await api(stack, host, { op: 'create', name: 'Ana' }); const roomId = created.roomId as string;
    const add = await callApi(stack, host, { op: 'addBot', roomId, level: 'normal' });
    expect(add.status).toBe(503); expect(add.body.error).toMatch(/Falta actualizar la base de datos/); expect(add.body.error).toMatch(/20261226/);
    expect((await stack.sql<{ n: number }>('select jsonb_array_length(bots) as n from public.rooms where id = $1', [roomId])).rows[0].n).toBe(0);
    const start = await callApi(stack, host, { op: 'start', roomId }); expect([400, 503]).toContain(start.status); // con un solo jugador ni siquiera debe intentarlo
    expect((await stack.sql<{ status: string }>('select status from public.rooms where id = $1', [roomId])).rows[0].status).toBe('lobby');
  }, 240_000);
});
