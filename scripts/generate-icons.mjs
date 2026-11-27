import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SIZES = Array.of(16, 32, 48, 128);
const OUT_DIR = path.resolve('src/icons');

function crc32(buf) {
    let crc = ~0;
    for (let i = 0; i < buf.length; i++) {
        crc ^= buf[i];
        for (let k = 0; k < 8; k++) {
            crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
        }
    }
    return (~crc) >>> 0;
}

function pngChunk(type, data) {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // RGBA

    const stride = width * 4;
    const raw = Buffer.alloc((stride + 1) * height);
    for (let y = 0; y < height; y++) {
        raw[y * (stride + 1)] = 0;
        rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
    }

    const compressed = zlib.deflateSync(raw, { level: 9 });
    const signature = Buffer.from(Array.of(137, 80, 78, 71, 13, 10, 26, 10));

    return Buffer.concat([
        signature,
        pngChunk('IHDR', ihdr),
        pngChunk('IDAT', compressed),
        pngChunk('IEND', Buffer.alloc(0))
    ]);
}

function distRoundedRect(px, py, cx, cy, hw, hh, r) {
    const qx = Math.abs(px - cx) - (hw - r);
    const qy = Math.abs(py - cy) - (hh - r);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function distSegment(px, py, ax, ay, bx, by) {
    const pax = px - ax;
    const pay = py - ay;
    const bax = bx - ax;
    const bay = by - ay;
    const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
    return Math.hypot(pax - bax * h, pay - bay * h);
}

function blend(dst, src) {
    const sa = src[3] / 255;
    const da = dst[3] / 255;
    const oa = sa + da * (1 - sa);
    if (oa <= 0) return Array.of(0, 0, 0, 0);
    return Array.of(
        (src[0] * sa + dst[0] * da * (1 - sa)) / oa,
        (src[1] * sa + dst[1] * da * (1 - sa)) / oa,
        (src[2] * sa + dst[2] * da * (1 - sa)) / oa,
        oa * 255
    );
}

function samplePixel(u, v) {
    let col = Array.of(0, 0, 0, 0);

    // 1. Фон squircle с градиентом #1d4ed8 -> #4f46e5
    const dBg = distRoundedRect(u, v, 64, 64, 60, 60, 28);
    if (dBg < 1) {
        const alpha = Math.max(0, Math.min(1, 0.5 - dBg));
        const t = (u + v) / 256;
        const r = 29 + (79 - 29) * t;
        const g = 78 + (70 - 78) * t;
        const b = 216 + (229 - 216) * t;
        col = blend(col, Array.of(r, g, b, alpha * 255));
    }

    // 2. Геометрическая монограмма "A"
    const dLeftLeg = distSegment(u, v, 52, 34, 31, 92) - 6.6;
    const dRightLeg = distSegment(u, v, 56, 34, 77, 92) - 6.6;
    const dTopCap = distSegment(u, v, 50, 34, 58, 34) - 6.6;
    const dCrossbar = distSegment(u, v, 40, 75, 68, 75) - 5.8;
    const dMonogram = Math.min(dLeftLeg, dRightLeg, dTopCap, dCrossbar);

    if (dMonogram < 1) {
        const a = Math.max(0, Math.min(1, 0.5 - dMonogram));
        col = blend(col, Array.of(255, 255, 255, a * 255));
    }

    // 3. Три маркера приоритета справа
    const dots = [
        { y: 39, color: Array.of(233, 30, 99) },  // Новый (#e91e63)
        { y: 64, color: Array.of(34, 197, 94) },  // Горячий (#22c55e)
        { y: 89, color: Array.of(245, 158, 11) }  // Тёплый (#f59e0b)
    ];

    for (const dot of dots) {
        const dist = Math.hypot(u - 97, v - dot.y);
        // Белая обводка
        const dRing = dist - 9.8;
        if (dRing < 1) {
            const a = Math.max(0, Math.min(1, 0.5 - dRing));
            col = blend(col, Array.of(255, 255, 255, a * 255));
        }
        // Цветной центр
        const dCore = dist - 7.8;
        if (dCore < 1) {
            const a = Math.max(0, Math.min(1, 0.5 - dCore));
            col = blend(col, Array.of(dot.color[0], dot.color[1], dot.color[2], a * 255));
        }
    }

    return col;
}

fs.mkdirSync(OUT_DIR, { recursive: true });

for (const size of SIZES) {
    const rgba = Buffer.alloc(size * size * 4);
    const ss = 4;

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            let r = 0;
            let g = 0;
            let b = 0;
            let a = 0;

            for (let sy = 0; sy < ss; sy++) {
                for (let sx = 0; sx < ss; sx++) {
                    const u = ((x + (sx + 0.5) / ss) / size) * 128;
                    const v = ((y + (sy + 0.5) / ss) / size) * 128;
                    const p = samplePixel(u, v);
                    r += p[0];
                    g += p[1];
                    b += p[2];
                    a += p[3];
                }
            }

            const n = ss * ss;
            const idx = (y * size + x) * 4;
            rgba[idx] = Math.round(r / n);
            rgba[idx + 1] = Math.round(g / n);
            rgba[idx + 2] = Math.round(b / n);
            rgba[idx + 3] = Math.round(a / n);
        }
    }

    const outPath = path.join(OUT_DIR, `icon-${size}.png`);
    fs.writeFileSync(outPath, encodePng(size, size, rgba));
    console.log(`Generated ${outPath}`);
}
