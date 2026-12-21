-- Data calon danyon. Aman dijalankan berulang kali.
-- Jalankan setelah migration: npm run db:setup -- --seed
-- Menimpa seluruh data kandidat, suara, dan status coblos pemilih.

delete from public.vote_tallies where true;
delete from public.candidates where true;
update public.voters set voted_at = null where voted_at is not null;

insert into public.candidates (
    id, number, name, photo_url, class_name, birth_place_date, hobby, vision
)
values
    (
        '11111111-1111-4111-8111-111111111111',
        1,
        'MAULANA AKBAR AS',
        '/candidates/calon-1.jpeg',
        'XI-TITL',
        'kab.Subang kec. Pamanukan, 12 februari 2010',
        'pelihara ikan arwana',
        'Menjadi komandan batalyon yang tegas, menjadikan taruna agar lebih disiplin, taat dengan hukum dan taat dengan kewajiban, peduli, ramah, dan lebih rajin'
    ),
    (
        '22222222-2222-4222-8222-222222222222',
        2,
        'Naufal Aydin Nashif',
        '/candidates/calon-2.jpeg',
        'XI RPL B',
        'Subang, 08 Mei 2009',
        'Bersepeda',
        'Menjadikan organisasi sebagai ruang tumbuh yang inklusif, kreatif, cerdas tekonlogi dan peduli lingkungan agar taruna/i berani bersuara, berkolaborasi dan berkarya'
    ),
    (
        '33333333-3333-4333-8333-333333333333',
        3,
        'Reyga Dwie Oktaviyana',
        '/candidates/calon-3.jpeg',
        'XI RPL B',
        'Subang, 07 Oktober 2009',
        'lari',
        'menjadikan staf batalyon taruna yang disiplin, teladan dan solid dalam kebersamaan'
    ),
    (
        '44444444-4444-4444-8444-444444444444',
        4,
        'Zasqia Aira U. H',
        '/candidates/calon-4.jpeg',
        'XI REKAYASA PERANGKAT LUNAK B',
        'Subang, 1 Agustus 2010',
        'Travelling, nyanyi',
        'Mewujudkan taruna-taruni yang berkarakter, berintegritas, disiplin, dan bertanggung jawab dengan berpedoman pada 8 poin Janji Taruna, serta menjunjung tinggi kepemimpinan, keteladanan, solidaritas, dan kehormatan sekolah.'
    );

insert into public.candidate_missions (candidate_id, position, text)
select mission.candidate_id, mission.position, mission.text
from (
    values
        ('11111111-1111-4111-8111-111111111111'::uuid, 1, 'Menjadikan kedisiplinan itu kewajiban bagi taruna.'),
        ('11111111-1111-4111-8111-111111111111'::uuid, 2, 'meningkatkan kesadaran taruna taruna agar lebih bersemangat untuk belajar'),
        ('11111111-1111-4111-8111-111111111111'::uuid, 3, 'Meningkatkan kesadaran kepedulian terhadap lingkungan sekolah'),
        ('11111111-1111-4111-8111-111111111111'::uuid, 4, 'mengembangkan sekolah ini dengan cara meningkatkan kedisiplinannya dan ketaatannya.'),
        ('22222222-2222-4222-8222-222222222222'::uuid, 1, 'membuka ruang aspirasi terbuka baik secara digital dan non digital'),
        ('22222222-2222-4222-8222-222222222222'::uuid, 2, 'mendorong semangat taruna/i utk ikut serta dalam kegiatan / perlombaan baik secara kesenian atau olahraga utk meningkatkan sinergi dan solidaritas'),
        ('22222222-2222-4222-8222-222222222222'::uuid, 3, 'memaksimalkan medali sosial organisasi dan mewujudkan digitalisasi terhadap kebutuhan taruna/i baik secara finansial dan non finansial'),
        ('22222222-2222-4222-8222-222222222222'::uuid, 4, 'menjalankan & memaksimalkan program hijau sekolah agar tercipta lingkungan yg bersih dan berkelanjutan'),
        ('33333333-3333-4333-8333-333333333333'::uuid, 1, 'menegakan keadilan untuk taruna dan taruni'),
        ('33333333-3333-4333-8333-333333333333'::uuid, 2, 'membangun solidaritas dan kekompakan'),
        ('33333333-3333-4333-8333-333333333333'::uuid, 3, 'meningkatkan kualitas kepemimpinan'),
        ('33333333-3333-4333-8333-333333333333'::uuid, 4, 'meningkatkan kedisiplinan'),
        ('44444444-4444-4444-8444-444444444444'::uuid, 1, 'Menanamkan dan mengamalkan 8 poin Janji Taruna melalui sikap dan tindakan nyata.'),
        ('44444444-4444-4444-8444-444444444444'::uuid, 2, 'Menegakkan disiplin, norma, etika, serta tata tertib dengan menjunjung tinggi sikap saling menghargai, kepedulian, dan solidaritas.'),
        ('44444444-4444-4444-8444-444444444444'::uuid, 3, 'Membangun jiwa kepemimpinan dan tanggung jawab serta menjadi wadah aspirasi bagi seluruh warga sekolah demi kepentingan dan kemajuan bersama.')
) as mission(candidate_id, position, text);

insert into public.voters (name, class_name, nit, role)
values
    ('TARUNA AHMAD RISKY', 'X RPL A', '1000001', 'taruna'),
    ('TARUNA BUDI SANTOSO', 'X RPL A', '1000002', 'taruna'),
    ('TARUNA CITRA DEWI', 'X RPL B', '1000003', 'taruna'),
    ('TARUNA DENI KURNIAWAN', 'XI RPL A', '1000004', 'taruna'),
    ('TARUNA EKA PUTRA', 'XI RPL B', '1000005', 'taruna'),
    ('BU SUNARTI', '', '', 'guru'),
    ('PAK HENDRA WIBOWO', '', '', 'guru')
on conflict do nothing;
