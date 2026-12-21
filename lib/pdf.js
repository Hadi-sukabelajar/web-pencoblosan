// ponytail: PDF teks, tabel, dan JPEG ditulis langsung pakai PDF syntax standar.
// Upgrade path: pakai pdfkit kalau butuh font Unicode penuh, grafik, atau multi-halaman otomatis.

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 48;
const FONT_REGULAR = 'F1';
const FONT_BOLD = 'F2';
const LOGO = 'Im1';
const ACCENT = '0.12 0.28 0.45';
const ROW_ALT = '0.975 0.98 0.985';
const TOTAL_BG = '0.92 0.95 0.98';
const MUTED = '0.35 0.39 0.44';
const LOGO_PATHS = [
    fileURLToPath(new URL('../public/logo-smkn2subang.jpg', import.meta.url)),
    fileURLToPath(new URL('../asset/logo-smkn2subang.jpg', import.meta.url))
];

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

function text(x, y, size, font, value, color = '0 0 0') {
    return `BT ${color} rg /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${escapeText(asciiText(value))}) Tj ET\n`;
}

function line(x1, y1, x2, y2, width = 0.6, color = '0.6 0.6 0.6') {
    return `${color} RG ${width} w ${x1} ${y1} m ${x2} ${y2} l S\n`;
}

function rightText(rightX, y, size, font, value, color = '0 0 0') {
    const label = asciiText(value);
    return text(rightX - label.length * size * 0.5, y, size, font, label, color);
}

function rect(x, y, width, height, color) {
    return `${color} rg ${x} ${y} ${width} ${height} re f\n`;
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

async function loadLogo() {
    for (const logoPath of LOGO_PATHS) {
        const buffer = await readFile(logoPath).catch(() => null);
        if (buffer) return buffer;
    }
    return null;
}

function jpegObject(buffer) {
    return `<< /Type /XObject /Subtype /Image /Width 220 /Height 229 /ColorSpace /DeviceRGB `
        + `/BitsPerComponent 8 /Filter /DCTDecode /Length ${buffer.length} >>\nstream\n`;
}

export async function buildPdf({ stats, results, generatedAt }) {
    const logo = await loadLogo();
    const content = [];
    const tableRight = PAGE_WIDTH - MARGIN;
    const cols = {
        number: MARGIN + 14,
        name: MARGIN + 62,
        votes: tableRight - 150,
        pct: tableRight
    };

    const headerTop = PAGE_HEIGHT - MARGIN;
    const logoSize = 52;
    let headerBottom;

    if (logo) {
        content.push(`q ${logoSize} 0 0 ${logoSize * 229 / 220} ${MARGIN} ${headerTop - logoSize} cm /${LOGO} Do Q\n`);
        const textX = MARGIN + logoSize + 18;
        content.push(text(textX, headerTop - 8, 11, FONT_BOLD, 'SMKN 2 SUBANG'));
        content.push(text(textX, headerTop - 28, 16, FONT_BOLD, 'REKAP HASIL PEMILIHAN', ACCENT));
        content.push(text(textX, headerTop - 48, 10, FONT_REGULAR, 'E-VOTE TARUNA DANYON', '0.3 0.3 0.3'));
        headerBottom = headerTop - logoSize - 10;
    } else {
        content.push(text(MARGIN, headerTop - 4, 11, FONT_BOLD, 'SMKN 2 SUBANG'));
        content.push(text(MARGIN, headerTop - 24, 16, FONT_BOLD, 'REKAP HASIL PEMILIHAN', ACCENT));
        content.push(text(MARGIN, headerTop - 44, 10, FONT_REGULAR, 'E-VOTE TARUNA DANYON', '0.3 0.3 0.3'));
        headerBottom = headerTop - 62;
    }

    content.push(line(MARGIN, headerBottom, tableRight, headerBottom, 1.6, ACCENT));
    content.push(line(MARGIN, headerBottom - 3, tableRight, headerBottom - 3, 0.5, ACCENT));
    content.push(rightText(tableRight, headerBottom - 18, 8, FONT_REGULAR, `Diekspor: ${generatedAt}`, '0.35 0.35 0.35'));

    let y = headerBottom - 46;
    content.push(rect(MARGIN, y - 6, tableRight - MARGIN, 22, '0.95 0.96 0.98'));
    content.push(text(MARGIN + 10, y, 10, FONT_BOLD, 'RINGKASAN', ACCENT));
    y -= 30;

    const summary = [
        ['Pemilih Terdaftar', stats.totalVoters],
        ['Total Suara Masuk', stats.totalVotes],
        ['Partisipasi', `${Number(stats.turnout).toFixed(1)}%`]
    ];
    summary.forEach(([label, value], index) => {
        const x = MARGIN + index * 168;
        content.push(text(x, y, 8, FONT_REGULAR, label.toUpperCase(), '0.4 0.4 0.4'));
        content.push(text(x, y - 16, 15, FONT_BOLD, value));
    });

    y -= 50;
    content.push(rect(MARGIN, y - 7, 3, 15, ACCENT));
    content.push(text(MARGIN + 11, y, 11, FONT_BOLD, 'Perolehan Suara per Calon', ACCENT));
    y -= 20;

    const headerHeight = 24;
    content.push(rect(MARGIN, y - headerHeight + 6, tableRight - MARGIN, headerHeight, ACCENT));
    content.push(text(cols.number, y, 9, FONT_BOLD, 'NO', '1 1 1'));
    content.push(text(cols.name, y, 9, FONT_BOLD, 'NAMA CALON', '1 1 1'));
    content.push(text(cols.votes - 12, y, 9, FONT_BOLD, 'SUARA', '1 1 1'));
    content.push(rightText(tableRight, y, 9, FONT_BOLD, '%', '1 1 1'));
    y -= headerHeight;

    results.forEach((result, rowIndex) => {
        const nameLines = wrapText(result.name, 40);
        const rowTop = y + 8;
        const rowBottom = y - (nameLines.length - 1) * 13 - 9;

        if (rowBottom < MARGIN + 44) {
            content.push(text(MARGIN, MARGIN + 24, 8, FONT_REGULAR, 'Bersambung...', '0.4 0.4 0.4'));
            y = PAGE_HEIGHT - MARGIN - 80;
        }

        if (rowIndex % 2 === 0) {
            content.push(rect(MARGIN, rowBottom, tableRight - MARGIN, rowTop - rowBottom, ROW_ALT));
        }

        content.push(text(cols.number, y, 9, FONT_BOLD, String(result.number).padStart(2, '0'), ACCENT));
        nameLines.forEach((nameLine, index) => {
            content.push(text(cols.name, y - index * 13, 9, FONT_REGULAR, nameLine, '0.1 0.1 0.1'));
        });
        content.push(text(cols.votes, y, 9, FONT_BOLD, result.votes, '0.1 0.1 0.1'));
        content.push(rightText(tableRight, y, 9, FONT_REGULAR, `${Number(result.pct).toFixed(1)}%`, MUTED));
        content.push(line(MARGIN, rowBottom, tableRight, rowBottom, 0.4, '0.89 0.91 0.93'));
        y = rowBottom - 16;
    });

    const totalTop = y + 8;
    const totalBottom = y - 10;
    content.push(rect(MARGIN, totalBottom, tableRight - MARGIN, totalTop - totalBottom, TOTAL_BG));
    content.push(line(MARGIN, totalTop, tableRight, totalTop, 0.7, ACCENT));
    content.push(text(cols.name, y, 10, FONT_BOLD, 'TOTAL SUARA', ACCENT));
    content.push(text(cols.votes, y, 10, FONT_BOLD, stats.totalVotes, ACCENT));
    content.push(rightText(tableRight, y, 10, FONT_BOLD, stats.totalVotes ? '100.0%' : '0.0%', ACCENT));
    y = totalBottom;

    content.push(line(MARGIN, MARGIN - 8, tableRight, MARGIN - 8, 0.5, '0.8 0.8 0.8'));
    content.push(text(MARGIN, MARGIN - 22, 7.5, FONT_REGULAR, 'E-VOTE TARUNA - SMKN 2 SUBANG', '0.4 0.4 0.4'));
    content.push(text(tableRight, MARGIN - 22, 7.5, FONT_REGULAR, 'Halaman 1', '0.4 0.4 0.4'));

    const stream = content.join('');
    const resources = logo
        ? `<< /Font << /${FONT_REGULAR} 5 0 R /${FONT_BOLD} 6 0 R >> /XObject << /${LOGO} 7 0 R >> >>`
        : `<< /Font << /${FONT_REGULAR} 5 0 R /${FONT_BOLD} 6 0 R >> >>`;

    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources ${resources} /Contents 4 0 R >>`,
        `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}endstream`,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
    ];

    if (logo) {
        objects.push(`${jpegObject(logo)}${logo.toString('latin1')}\nendstream`);
    }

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
