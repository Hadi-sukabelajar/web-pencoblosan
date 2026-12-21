import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPdf } from '../lib/pdf.js';

const stats = {
    totalVoters: 120,
    votedVoters: 84,
    totalVotes: 84,
    totalCandidates: 2,
    turnout: 70
};

const results = [
    { number: 1, name: 'MAULANA AKBAR AS', votes: 50, pct: 59.5 },
    { number: 2, name: 'Naufal Aydin Nashif', votes: 34, pct: 40.5 }
];

test('buildPdf menghasilkan PDF dengan struktur dasar yang valid', async () => {
    const buffer = await buildPdf({ stats, results, generatedAt: '21 Des 2026 10.00.00' });

    assert.ok(Buffer.isBuffer(buffer));
    assert.equal(buffer.subarray(0, 8).toString('latin1'), '%PDF-1.4');
    assert.match(buffer.toString('latin1'), /%%EOF\n$/);
    assert.match(buffer.toString('latin1'), /\/Type \/Catalog/);
    assert.match(buffer.toString('latin1'), /\/Length \d+/);
});

test('buildPdf menyisipkan logo sekolah sebagai XObject JPEG', async () => {
    const pdf = (await buildPdf({ stats, results, generatedAt: '21 Des 2026 10.00.00' })).toString('latin1');

    assert.match(pdf, /\/Subtype \/Image/);
    assert.match(pdf, /\/Filter \/DCTDecode/);
    assert.match(pdf, /\/Width 220 \/Height 229/);
    assert.match(pdf, /\/Im1 Do/);
});

test('buildPdf memuat angka dan nama paslon', async () => {
    const pdf = (await buildPdf({ stats, results, generatedAt: '21 Des 2026 10.00.00' })).toString('latin1');

    assert.match(pdf, /MAULANA AKBAR AS/);
    assert.match(pdf, /Naufal Aydin Nashif/);
    assert.match(pdf, /\(50\) Tj/);
    assert.match(pdf, /\(34\) Tj/);
    assert.match(pdf, /\(PEMILIH TERDAFTAR\) Tj/);
    assert.match(pdf, /\(70\.0%\) Tj/);
    assert.match(pdf, /SMKN 2 SUBANG/);
});

test('buildPdf menangani hasil kosong', async () => {
    const pdf = (await buildPdf({
        stats: { ...stats, totalVotes: 0, turnout: 0 },
        results: [],
        generatedAt: '21 Des 2026 10.00.00'
    })).toString('latin1');

    assert.match(pdf, /\(0\) Tj/);
    assert.match(pdf, /TOTAL SUARA/);
});
