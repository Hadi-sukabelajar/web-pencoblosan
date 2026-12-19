import WebSocket from 'ws';
import { createClient } from '@supabase/supabase-js';
import { loadEnv } from './load-env.mjs';

loadEnv();

const url = process.env.TEST_SUPABASE_URL;
const key = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY;
const base = process.env.TEST_BASE_URL || 'http://localhost:3000';
const count = Number(process.env.LOAD_TEST_VOTERS) || 2000;
const concurrency = Number(process.env.LOAD_TEST_CONCURRENCY) || 20;
const prefix = 'LOADTEST';

if (!url || !key) {
    console.error('Wajib set TEST_SUPABASE_URL dan TEST_SUPABASE_SERVICE_ROLE_KEY di environment.');
    console.error('Script ini hanya boleh dijalankan pada project Supabase TEST, bukan production.');
    process.exit(1);
}
if (url === process.env.SUPABASE_URL) {
    console.error('TEST_SUPABASE_URL sama dengan SUPABASE_URL production. Ditolak.');
    process.exit(1);
}
if (!Number.isInteger(count) || count < 1 || count > 5000) {
    console.error('LOAD_TEST_VOTERS harus 1–5000.');
    process.exit(1);
}
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 100) {
    console.error('LOAD_TEST_CONCURRENCY harus 1–100.');
    process.exit(1);
}

const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    realtime: { transport: WebSocket }
});

function assert(condition, message) {
    if (!condition) throw new Error(message);
}

async function callRpc(name, params) {
    const { data, error } = await supabase.rpc(name, params);
    if (error) throw new Error(`${name}: ${error.message}`);
    return data;
}

async function readTable(table) {
    const { data, error } = await supabase.from(table).select('*');
    if (error) throw new Error(`${table}: ${error.message}`);
    return data || [];
}

async function api(path, { method = 'GET', body, cookie = '' } = {}) {
    const response = await fetch(`${base}${path}`, {
        method,
        headers: {
            'Content-Type': 'application/json',
            ...(cookie ? { Cookie: cookie } : {})
        },
        body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await response.text();
    let payload;
    try {
        payload = JSON.parse(text);
    } catch {
        payload = text;
    }
    const setCookie = response.headers.get('set-cookie') || '';
    const sessionCookie = setCookie.match(/evote_session=[^;]+/)?.[0] || cookie;
    return { status: response.status, payload, cookie: sessionCookie };
}

function makeRows(n) {
    return Array.from({ length: n }, (_, index) => ({
        name: `LOADTEST TARUNA ${String(index + 1).padStart(4, '0')}`,
        className: 'TEST',
        nit: `${prefix}${String(index + 1).padStart(4, '0')}`
    }));
}

async function mapLimit(items, limit, worker) {
    const results = new Array(items.length);
    let next = 0;
    async function run() {
        while (next < items.length) {
            const index = next;
            next += 1;
            results[index] = await worker(items[index], index);
        }
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
    return results;
}

async function setup() {
    await supabase.from('settings').update({ is_voting_open: true, allow_self_registration: true }).eq('id', 1);

    let candidates = await readTable('candidates');
    if (candidates.length < 2) {
        for (const number of [1, 2]) {
            if (candidates.some(item => item.number === number)) continue;
            await callRpc('save_candidate', {
                p_id: null,
                p_number: number,
                p_name: `Kandidat Load Test ${number}`,
                p_photo_url: '',
                p_class_name: '',
                p_birth_place_date: '',
                p_hobby: '',
                p_vision: 'Load test',
                p_missions: ['Load test']
            });
        }
        candidates = await readTable('candidates');
    }
    assert(candidates.length >= 2, 'Minimal dua kandidat diperlukan.');
    return candidates.sort((a, b) => a.number - b.number).slice(0, 2);
}

async function cleanup(rows) {
    await callRpc('reset_votes', {});
    const nits = rows.map(row => row.nit);
    for (let i = 0; i < nits.length; i += 500) {
        const chunk = nits.slice(i, i + 500);
        const { data, error } = await supabase.from('voters').delete().in('nit', chunk);
        if (error) throw new Error(`cleanup voters: ${error.message}`);
    }
}

const rows = makeRows(count);
let candidates = [];
let cleanupDone = false;

try {
    const health = await api('/api/health');
    assert(health.status === 200, `Health check gagal: ${health.status} ${JSON.stringify(health.payload)}`);

    candidates = await setup();
    console.log(`Target: ${url}`);
    console.log(`API: ${base}, voters: ${count}, concurrency: ${concurrency}`);

    const imported = await callRpc('import_voters', { p_rows: rows });
    assert(Number(imported.added) === count, `Import gagal: ${JSON.stringify(imported)}`);
    console.log(`Import DPT: ${imported.added} added, ${imported.skipped} skipped, ${imported.invalid} invalid`);

    const started = Date.now();
    const results = await mapLimit(rows, concurrency, async (row, index) => {
        const login = await api('/api/auth/voter/login', {
            method: 'POST',
            body: { name: row.name, className: row.className, nit: row.nit }
        });
        if (login.status !== 200) {
            return { nit: row.nit, ok: false, stage: 'login', status: login.status, payload: login.payload };
        }
        const candidate = candidates[index % candidates.length];
        const vote = await api('/api/vote', {
            method: 'POST',
            body: { candidateId: candidate.id },
            cookie: login.cookie
        });
        if (vote.status !== 200) {
            return { nit: row.nit, ok: false, stage: 'vote', status: vote.status, payload: vote.payload };
        }
        return { nit: row.nit, ok: true, code: vote.payload?.receipt?.code };
    });
    const elapsed = Date.now() - started;

    const failed = results.filter(item => !item.ok);
    console.log(`Voting selesai dalam ${elapsed} ms (${Math.round(count / (elapsed / 1000))} req/s)`);
    if (failed.length) {
        console.error(`Gagal ${failed.length} voter. Contoh:`, JSON.stringify(failed.slice(0, 5)));
        throw new Error('Load test gagal pada sebagian voter.');
    }

    const uniqueCodes = new Set(results.map(item => item.code));
    assert(uniqueCodes.size === count, `Kode bukti duplikat: ${uniqueCodes.size}/${count}`);

    const duplicate = await api('/api/vote', {
        method: 'POST',
        body: { candidateId: candidates[0].id },
        cookie: ''
    });
    assert(duplicate.status === 401, `Vote tanpa sesi harus 401, dapat ${duplicate.status}`);

    const voters = await readTable('voters');
    const testVoters = voters.filter(item => item.nit.startsWith(prefix));
    assert(testVoters.length === count, `Jumlah voter test ${testVoters.length}, expected ${count}`);
    assert(testVoters.every(item => item.voted_at), 'Ada voter test yang belum tercatat voting.');

    const tallies = await readTable('vote_tallies');
    const totalVotes = tallies.reduce((sum, item) => sum + Number(item.votes || 0), 0);
    assert(totalVotes === count, `Total tally ${totalVotes}, expected ${count}`);
    assert(
        tallies.filter(item => candidates.some(c => c.id === item.candidate_id))
            .reduce((sum, item) => sum + Number(item.votes || 0), 0) === count,
        'Suara tidak tersebar sesuai kandidat test.'
    );

    console.log(`Tally final: ${JSON.stringify(tallies.map(item => ({ candidate_id: item.candidate_id, votes: item.votes })))}`);
    console.log('LOAD TEST LULUS: 2000 vote masuk, bukti unik, satu suara per NIT, tally konsisten.');
} catch (error) {
    console.error('LOAD TEST GAGAL:', error.message);
    process.exitCode = 1;
} finally {
    if (rows.length && !cleanupDone) {
        try {
            await cleanup(rows);
            console.log('Cleanup selesai: vote direset, voter test dihapus.');
        } catch (error) {
            console.error('Cleanup gagal:', error.message);
            process.exitCode = 1;
        }
    }
}
