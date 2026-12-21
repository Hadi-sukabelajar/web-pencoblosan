// ponytail: teks + tabel pakai PDF syntax standar, tanpa dependency.
// Upgrade path: pakai pdfkit kalau butuh logo, foto, atau grafik.

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 48;
const FONT_REGULAR = 'F1';
const FONT_BOLD = 'F2';

function escapeText(value) {
    return String(value ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/\(/g, '\\(')
        .replace(/\)/g, '\\)');
}

function asciiText(value) {
    return String(value ?? '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\x20-\x7E]/g, '?');
}

function text(x, y, size, font, value) {
    return `BT /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${escapeText(asciiText(value))}) Tj ET\n`;
}

function line(x1, y1, x2, y2, width = 0.6) {
    return `${width} w ${x1} ${y1} m ${x2} ${y2} l S\n`;
}

function wrapText(value, maxChars) {
    const words = asciiText(value).split(/\s+/).filter(Boolean);
    const lines = [];
    let current = '';

    words.forEach(word => {
        const candidate = current ? `${current} ${word}` : word;
        if (candidate.length > maxChars && current) {
            lines.push(current);
            current = word;
        } else {
            current = candidate;
        }
    });

    if (current) lines.push(current);
    return lines;
}

export function buildPdf({ stats, results, generatedAt }) {
    const content = [];
    let y = PAGE_HEIGHT - MARGIN;

    content.push(text(MARGIN, y, 18, FONT_BOLD, 'E-VOTE TARUNA - REKAP HASIL PEMILIHAN'));
    y -= 26;
    content.push(text(MARGIN, y, 9, FONT_REGULAR, `Diekspor: ${generatedAt}`));
    y -= 20;
    content.push(line(MARGIN, y, PAGE_WIDTH - MARGIN, y, 1));

    y -= 28;
    content.push(text(MARGIN, y, 10, FONT_BOLD, 'Ringkasan'));
    y -= 18;
    content.push(text(MARGIN, y, 10, FONT_REGULAR, `Pemilih Terdaftar: ${stats.totalVoters}`));
    y -= 15;
    content.push(text(MARGIN, y, 10, FONT_REGULAR, `Total Suara Masuk: ${stats.totalVotes}`));
    y -= 15;
    content.push(text(MARGIN, y, 10, FONT_REGULAR, `Partisipasi: ${Number(stats.turnout).toFixed(1)}%`));

    y -= 30;
    content.push(text(MARGIN, y, 10, FONT_BOLD, 'Perolehan Suara'));
    y -= 18;

    const cols = {
        number: MARGIN,
        name: MARGIN + 58,
        votes: PAGE_WIDTH - MARGIN - 150,
        pct: PAGE_WIDTH - MARGIN - 55
    };
    const tableRight = PAGE_WIDTH - MARGIN;

    content.push(line(MARGIN, y, tableRight, y, 0.8));
    y -= 16;
    content.push(text(cols.number, y, 9, FONT_BOLD, 'No'));
    content.push(text(cols.name, y, 9, FONT_BOLD, 'Nama Paslon'));
    content.push(text(cols.votes, y, 9, FONT_BOLD, 'Suara'));
    content.push(text(cols.pct, y, 9, FONT_BOLD, 'Persentase'));
    y -= 8;
    content.push(line(MARGIN, y, tableRight, y, 0.6));
    y -= 18;

    results.forEach(result => {
        const nameLines = wrapText(result.name, 42);
        const rowHeight = Math.max(20, nameLines.length * 12 + 8);

        if (y - rowHeight < MARGIN + 40) {
            content.push(text(MARGIN, MARGIN, 8, FONT_REGULAR, 'Bersambung...'));
            y = PAGE_HEIGHT - MARGIN;
        }

        content.push(text(cols.number, y, 9, FONT_REGULAR, String(result.number).padStart(2, '0')));
        nameLines.forEach((nameLine, index) => {
            content.push(text(cols.name, y - index * 12, 9, FONT_REGULAR, nameLine));
        });
        content.push(text(cols.votes, y, 9, FONT_REGULAR, result.votes));
        content.push(text(cols.pct, y, 9, FONT_REGULAR, `${Number(result.pct).toFixed(1)}%`));
        y -= rowHeight;
        content.push(line(MARGIN, y, tableRight, y, 0.4));
        y -= 12;
    });

    content.push(text(cols.name, y, 9, FONT_BOLD, 'TOTAL'));
    content.push(text(cols.votes, y, 9, FONT_BOLD, stats.totalVotes));
    content.push(text(cols.pct, y, 9, FONT_BOLD, stats.totalVotes ? '100.0%' : '0.0%'));

    const stream = content.join('');
    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /${FONT_REGULAR} 5 0 R /${FONT_BOLD} 6 0 R >> >> /Contents 4 0 R >>`,
        `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}endstream`,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
    ];

    let pdf = '%PDF-1.4\n';
    const offsets = [0];

    objects.forEach((object, index) => {
        offsets.push(Buffer.byteLength(pdf, 'latin1'));
        pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    });

    const xrefOffset = Buffer.byteLength(pdf, 'latin1');
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    offsets.slice(1).forEach(offset => {
        pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
    });
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

    return Buffer.from(pdf, 'latin1');
}
