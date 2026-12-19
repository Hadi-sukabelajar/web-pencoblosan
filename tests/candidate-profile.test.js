import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const seed = readFileSync(new URL('supabase/seed.sql', root), 'utf8');
const html = readFileSync(new URL('public/index.html', root), 'utf8');

test('empat calon danyon punya foto, visi misi, kelas, tempat tanggal lahir, dan hobi', () => {
    for (let number = 1; number <= 4; number += 1) {
        const photo = `/candidates/calon-${number}.jpeg`;
        assert.ok(seed.includes(photo), `seed belum memuat ${photo}`);
        assert.ok(existsSync(new URL(`public${photo}`, root)), `file ${photo} tidak ada`);
    }

    for (const field of ['class_name', 'birth_place_date', 'hobby', 'vision']) {
        assert.ok(seed.includes(field), `kolom ${field} tidak ada di seed`);
    }
    assert.equal((seed.match(/'MAULANA AKBAR AS'|'Naufal Aydin Nashif'|'Reyga Dwie Oktaviyana'|'Zasqia Aira U\. H'/g) || []).length, 4);

    for (const id of ['detailCandClass', 'detailCandBirth', 'detailCandHobby', 'candClassInput', 'candBirthInput', 'candHobbyInput']) {
        assert.ok(html.includes(`id="${id}"`), `elemen ${id} tidak ada di halaman`);
    }
});
