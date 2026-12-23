import {
    CajaDaySummary,
    CajaMovement,
    CajaWeekSummary,
    formatMXN,
    formatSpanishDateLong,
    formatSpanishDateShort,
} from '@/types/caja';

/**
 * Cleans up vehicle info strings (removes redundant "Mod.", trailing bullets, or empty segments).
 */
export function cleanVehicleInfo(raw?: string): string {
    if (!raw) return '';
    return raw
        .replace(/\bmod\.\s*/gi, '')
        .split(/[•·|]/)
        .map(part => part.trim())
        .filter(Boolean)
        .join(' · ');
}

/**
 * Generates formatted WhatsApp message text for a Daily Cash Cut (Corte Diario).
 */
export function buildDailyWhatsAppText(day: CajaDaySummary): string {
    const lines: string[] = [];
    const statusLabel = day.status === 'CERRADA' ? 'Corte Cerrado' : 'Corte en Curso';

    lines.push(`*CONTROL DE CAJA • CarMD*`);
    lines.push(`📅 *${formatSpanishDateLong(day.date)}*`);
    lines.push(`📌 Estado: *${statusLabel}*`);
    lines.push('');

    lines.push(`💵 *Caja Inicial:* ${formatMXN(day.effectiveInitial)}`);
    if (day.isAdjusted) {
        if (day.carryoverFromDate) {
            lines.push(
                `   _(Ajustada de ${formatMXN(day.autoInitial)} a ${formatMXN(day.effectiveInitial)} • Motivo: ${day.adjustmentReason || 'Sin especificar'})_`
            );
        } else {
            lines.push(`   _(Apertura: ${day.adjustmentReason || 'Fondo inicial'})_`);
        }
    } else if (day.carryoverFromDate) {
        lines.push(`   _(Arrastre del corte ${formatSpanishDateShort(day.carryoverFromDate)})_`);
    }

    const cobros = day.movements
        .filter(m => m.type === 'COBRO')
        .slice()
        .reverse();
    const gastos = day.movements
        .filter(m => m.type === 'GASTO')
        .slice()
        .reverse();

    lines.push(`🟢 *+ Cobros (${cobros.length}):* +${formatMXN(day.totalCobros)}`);
    lines.push(`🔴 *- Gastos (${gastos.length}):* -${formatMXN(day.totalGastos)}`);
    lines.push(`━━━━━━━━━━━━━━━━━━`);
    lines.push(`💰 *EFECTIVO EN CAJA:* *${formatMXN(day.closingBalance)}*`);

    if (cobros.length > 0) {
        lines.push('');
        lines.push(`*COBROS DEL DÍA:*`);
        for (const m of cobros) {
            const cleanedCar = cleanVehicleInfo(m.vehicleInfo);
            const carTag = m.vehiclePlate
                ? ` [${m.vehiclePlate}${cleanedCar ? ` · ${cleanedCar}` : ''}]`
                : '';
            const timeTag = m.time ? `${m.time} · ` : '';
            lines.push(`• ${timeTag}${m.concept}${carTag}: *+${formatMXN(m.amount)}*`);
        }
    }

    if (gastos.length > 0) {
        lines.push('');
        lines.push(`*GASTOS DEL DÍA:*`);
        for (const m of gastos) {
            const cleanedCar = cleanVehicleInfo(m.vehicleInfo);
            const carTag = m.vehiclePlate
                ? ` [${m.vehiclePlate}${cleanedCar ? ` · ${cleanedCar}` : ''}]`
                : '';
            const timeTag = m.time ? `${m.time} · ` : '';
            const photoIcon = m.photoUrl ? ' 📷' : '';
            lines.push(`• ${timeTag}${m.concept}${carTag}: *-${formatMXN(m.amount)}*${photoIcon}`);
        }
    }

    if (day.closingNotes) {
        lines.push('');
        lines.push(`📝 *Observaciones:* ${day.closingNotes}`);
    }

    const withPhotos = [...cobros, ...gastos].filter(m => Boolean(m.photoUrl));
    if (withPhotos.length > 0) {
        lines.push('');
        lines.push(`📷 *Recibos adjuntos (${withPhotos.length}):*`);
        for (const m of withPhotos) {
            lines.push(`• ${m.concept} (${formatMXN(m.amount)}): ${m.photoUrl}`);
        }
    }

    return lines.join('\n');
}

/**
 * Generates formatted WhatsApp message text for a Weekly Summary (Resumen Semanal).
 */
export function buildWeeklyWhatsAppText(week: CajaWeekSummary): string {
    const lines: string[] = [];
    lines.push(`*RESUMEN SEMANAL DE CAJA • CarMD*`);
    lines.push(`📅 *${formatSpanishDateShort(week.weekStart)} al ${formatSpanishDateShort(week.weekEnd)}*`);
    lines.push('');

    lines.push(`💵 *Caja Inicial Semana:* ${formatMXN(week.openingBalance)}`);
    lines.push(`🟢 *+ Total Cobros:* +${formatMXN(week.totalCobros)}`);
    lines.push(`🔴 *- Total Gastos:* -${formatMXN(week.totalGastos)}`);
    if (Math.abs(week.netIntraWeekAdjustments) >= 0.01) {
        const sign = week.netIntraWeekAdjustments > 0 ? '+' : '';
        lines.push(`⚠️ *Ajustes de Caja:* ${sign}${formatMXN(week.netIntraWeekAdjustments)}`);
    }
    lines.push(`━━━━━━━━━━━━━━━━━━`);
    lines.push(`💰 *EFECTIVO FINAL EN CAJA:* *${formatMXN(week.closingBalance)}*`);

    const activeDays = week.days.filter(d => d.movementsCount > 0 || d.isAdjusted);
    if (activeDays.length > 0) {
        lines.push('');
        lines.push(`*DESGLOSE POR DÍA:*`);
        for (const d of activeDays) {
            lines.push(
                `• *${formatSpanishDateShort(d.date)}:* +${formatMXN(d.totalCobros)} | -${formatMXN(d.totalGastos)} ➔ *${formatMXN(d.closingBalance)}*`
            );
        }
    }

    if (week.gastosByCategory.length > 0) {
        lines.push('');
        lines.push(`*GASTOS POR CATEGORÍA:*`);
        for (const c of week.gastosByCategory) {
            lines.push(`• ${c.category} (${c.count}): -${formatMXN(c.amount)}`);
        }
    }

    const nonZeroAdjustments = week.adjustments.filter(a => Math.abs(a.delta) >= 0.01 || a.reason);
    if (nonZeroAdjustments.length > 0) {
        lines.push('');
        lines.push(`*NOTAS / AJUSTES DE CAJA INICIAL:*`);
        for (const a of nonZeroAdjustments) {
            const deltaText = Math.abs(a.delta) >= 0.01
                ? ` (${formatMXN(a.previousAmount)} → ${formatMXN(a.newAmount)})`
                : ` (${formatMXN(a.newAmount)})`;
            lines.push(`• ${formatSpanishDateShort(a.date)}${deltaText}: ${a.reason}`);
        }
    }

    return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Canvas 2D Editorial Statement Renderer (CarMD OS Brand Identity)
// ---------------------------------------------------------------------------

const FONT_SANS = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const BRAND_ORANGE = '#F16315';

let cachedLogoImg: HTMLImageElement | null = null;

function loadCarMDLogo(): Promise<HTMLImageElement | null> {
    if (cachedLogoImg && cachedLogoImg.complete && cachedLogoImg.naturalWidth > 0) {
        return Promise.resolve(cachedLogoImg);
    }
    return new Promise((resolve) => {
        if (typeof window === 'undefined') {
            resolve(null);
            return;
        }
        const img = new window.Image();
        img.crossOrigin = 'anonymous';
        const timer = setTimeout(() => resolve(null), 2000);
        img.onload = () => {
            clearTimeout(timer);
            cachedLogoImg = img;
            resolve(img);
        };
        img.onerror = () => {
            clearTimeout(timer);
            resolve(null);
        };
        img.src = '/logo.png';
    });
}

function drawRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
}

function wrapTextLines(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number,
    maxLines: number = 2
): string[] {
    if (!text) return [''];
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let current = '';

    for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (ctx.measureText(candidate).width <= maxWidth) {
            current = candidate;
        } else {
            if (current) {
                lines.push(current);
                current = word;
                if (lines.length >= maxLines) {
                    let last = lines[maxLines - 1];
                    while (last.length > 3 && ctx.measureText(`${last}…`).width > maxWidth) {
                        last = last.slice(0, -1);
                    }
                    lines[maxLines - 1] = `${last}…`;
                    return lines;
                }
            } else {
                let part = word;
                while (part.length > 3 && ctx.measureText(`${part}…`).width > maxWidth) {
                    part = part.slice(0, -1);
                }
                lines.push(`${part}…`);
                current = '';
                if (lines.length >= maxLines) return lines;
            }
        }
    }
    if (current && lines.length < maxLines) {
        lines.push(current);
    }
    return lines.length > 0 ? lines : [''];
}

function truncateSingleLine(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
    if (!text || ctx.measureText(text).width <= maxWidth) return text;
    let s = text;
    while (s.length > 3 && ctx.measureText(`${s}…`).width > maxWidth) {
        s = s.slice(0, -1);
    }
    return `${s}…`;
}

function drawPill(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    text: string,
    opts: {
        bg: string;
        fg: string;
        border?: string;
        font?: string;
        padX?: number;
        height?: number;
        radius?: number;
        dotColor?: string;
    }
): number {
    const padX = opts.padX ?? 9;
    const h = opts.height ?? 20;
    const r = opts.radius ?? 6;
    ctx.font = opts.font ?? `700 10.5px ${FONT_SANS}`;
    const dotSpace = opts.dotColor ? 11 : 0;
    const textW = ctx.measureText(text).width;
    const totalW = Math.ceil(padX * 2 + dotSpace + textW);

    drawRoundedRect(ctx, x, y, totalW, h, r);
    ctx.fillStyle = opts.bg;
    ctx.fill();

    if (opts.border) {
        ctx.lineWidth = 1;
        ctx.strokeStyle = opts.border;
        ctx.stroke();
    }

    if (opts.dotColor) {
        ctx.beginPath();
        ctx.arc(x + padX + 3, y + h / 2, 3, 0, Math.PI * 2);
        ctx.fillStyle = opts.dotColor;
        ctx.fill();
    }

    ctx.fillStyle = opts.fg;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + padX + dotSpace, y + h / 2 + 0.5);
    ctx.textBaseline = 'alphabetic';

    return totalW;
}

/**
 * Draws the official CarMD editorial header (matching ServiceNoteTemplate & ReceptionPDF).
 */
function drawEditorialHeader(
    ctx: CanvasRenderingContext2D,
    logoImg: HTMLImageElement | null,
    opts: {
        cardX: number;
        cardY: number;
        cardW: number;
        padX: number;
        title: string;
        subtitleDate: string;
        badgeText: string;
        isClosed: boolean;
    }
): number {
    const { cardX, cardY, cardW, padX, title, subtitleDate, badgeText, isClosed } = opts;
    const innerW = cardW - padX * 2;
    const leftX = cardX + padX;
    const rightX = cardX + cardW - padX;
    const topY = cardY + 26;

    // Left: Official CarMD Logo
    if (logoImg && logoImg.naturalWidth > 0) {
        const targetH = 58;
        const ratio = logoImg.naturalWidth / logoImg.naturalHeight;
        const targetW = Math.round(targetH * ratio);
        ctx.drawImage(logoImg, leftX, topY, targetW, targetH);
    } else {
        // Clean typographic fallback if image fails
        ctx.font = `300 30px ${FONT_SANS}`;
        ctx.fillStyle = '#0F172A';
        ctx.fillText('Car', leftX, topY + 34);
        const carW = ctx.measureText('Car').width;
        ctx.font = `900 30px ${FONT_SANS}`;
        ctx.fillStyle = BRAND_ORANGE;
        ctx.fillText('MD', leftX + carW, topY + 34);

        ctx.fillStyle = BRAND_ORANGE;
        ctx.fillRect(leftX, topY + 41, 130, 2.5);
        ctx.font = `700 8px ${FONT_SANS}`;
        ctx.fillStyle = '#334155';
        ctx.fillText('DIAGNÓSTICO MECÁNICO AUTOMOTRIZ', leftX, topY + 53);
    }

    // Right: Title, Date & Status Pill
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F172A';
    ctx.font = `900 18px ${FONT_SANS}`;
    ctx.fillText(title, rightX, topY + 18);

    ctx.fillStyle = '#475569';
    ctx.font = `600 13px ${FONT_SANS}`;
    ctx.fillText(subtitleDate, rightX, topY + 37);
    ctx.textAlign = 'left';

    // Measure status pill & align right
    ctx.font = `800 10.5px ${FONT_SANS}`;
    const pillTextW = ctx.measureText(badgeText).width;
    const pillW = Math.ceil(pillTextW + 31);
    drawPill(ctx, rightX - pillW, topY + 45, badgeText, {
        bg: isClosed ? '#ECFDF5' : '#FFF7ED',
        fg: isClosed ? '#047857' : '#C2410C',
        border: isClosed ? '#A7F3D0' : '#FED7AA',
        dotColor: isClosed ? '#10B981' : BRAND_ORANGE,
        font: `800 10.5px ${FONT_SANS}`,
        height: 22,
        radius: 11,
        padX: 10,
    });

    // Editorial dark divider rule with CarMD orange accent lead
    const dividerY = topY + 78;
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(leftX, dividerY, innerW, 2);
    ctx.fillStyle = BRAND_ORANGE;
    ctx.fillRect(leftX, dividerY, 76, 2);

    return dividerY;
}

/**
 * Draws the asymmetric Financial Summary Block:
 * 1) Hero Dark Slate Balance Banner (Efectivo Disponible en Caja)
 * 2) Clean 3-Column Breakdown Strip (Caja Inicial | + Cobros | - Gastos)
 */
function drawFinancialHeroBlock(
    ctx: CanvasRenderingContext2D,
    opts: {
        x: number;
        y: number;
        w: number;
        heroLabel: string;
        heroBalance: number;
        heroEquation: string;
        col1: { label: string; value: string; sub: string; isAdjusted?: boolean };
        col2: { label: string; value: string; sub: string };
        col3: { label: string; value: string; sub: string };
    }
): number {
    const { x, y, w, heroLabel, heroBalance, heroEquation, col1, col2, col3 } = opts;

    // 1. Hero Balance Card (#0F172A)
    const heroH = 92;
    drawRoundedRect(ctx, x, y, w, heroH, 16);
    ctx.fillStyle = '#0F172A';
    ctx.fill();

    // Subtle warm accent line at left inside hero
    ctx.save();
    drawRoundedRect(ctx, x, y, w, heroH, 16);
    ctx.clip();
    const grad = ctx.createLinearGradient(x, y, x + w, y + heroH);
    grad.addColorStop(0, 'rgba(241, 99, 21, 0.16)');
    grad.addColorStop(0.45, 'rgba(241, 99, 21, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, heroH);
    ctx.restore();

    ctx.fillStyle = '#FDBA74'; // Warm orange-tinted label (high contrast on #0F172A)
    ctx.font = `800 11px ${FONT_SANS}`;
    ctx.fillText(heroLabel, x + 22, y + 27);

    const balanceText = formatMXN(heroBalance);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 34px ${FONT_SANS}`;
    ctx.fillText(balanceText, x + 22, y + 66);

    const balW = ctx.measureText(balanceText).width;
    ctx.fillStyle = '#94A3B8';
    ctx.font = `700 12px ${FONT_SANS}`;
    ctx.fillText('MXN', x + 22 + balW + 8, y + 65);

    // Right side equation box inside hero
    ctx.textAlign = 'right';
    ctx.fillStyle = '#CBD5E1';
    ctx.font = `600 11.5px ${FONT_SANS}`;
    ctx.fillText('Fórmula del corte', x + w - 22, y + 38);

    ctx.fillStyle = '#F8FAFC';
    const maxEqW = Math.max(180, w - (balW + 110));
    ctx.font = `700 12.5px ${FONT_SANS}`;
    if (ctx.measureText(heroEquation).width > maxEqW) {
        ctx.font = `700 11px ${FONT_SANS}`;
    }
    ctx.fillText(truncateSingleLine(ctx, heroEquation, maxEqW), x + w - 22, y + 58);
    ctx.textAlign = 'left';

    // 2. 3-Column Ledger Breakdown Strip
    const stripY = y + heroH + 12;
    const stripH = 84;
    drawRoundedRect(ctx, x, stripY, w, stripH, 14);
    ctx.fillStyle = '#F8FAFC';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#E2E8F0';
    ctx.stroke();

    const colW = w / 3;

    // Vertical hairline dividers
    for (let i = 1; i <= 2; i++) {
        const divX = Math.round(x + colW * i) + 0.5;
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(divX, stripY + 14);
        ctx.lineTo(divX, stripY + stripH - 14);
        ctx.stroke();
    }

    // Column 1: Caja Inicial
    const c1X = x + 18;
    ctx.fillStyle = col1.isAdjusted ? '#B45309' : '#64748B';
    ctx.font = `800 10.5px ${FONT_SANS}`;
    ctx.fillText(col1.label, c1X, stripY + 23);

    ctx.fillStyle = '#0F172A';
    ctx.font = `900 20px ${FONT_SANS}`;
    ctx.fillText(col1.value, c1X, stripY + 49);

    ctx.fillStyle = col1.isAdjusted ? '#B45309' : '#64748B';
    ctx.font = `600 11px ${FONT_SANS}`;
    ctx.fillText(truncateSingleLine(ctx, col1.sub, colW - 32), c1X, stripY + 68);

    // Column 2: + Cobros
    const c2X = x + colW + 18;
    ctx.fillStyle = '#047857';
    ctx.font = `800 10.5px ${FONT_SANS}`;
    ctx.fillText(col2.label, c2X, stripY + 23);

    ctx.fillStyle = '#047857';
    ctx.font = `900 20px ${FONT_SANS}`;
    ctx.fillText(col2.value, c2X, stripY + 49);

    ctx.fillStyle = '#059669';
    ctx.font = `600 11px ${FONT_SANS}`;
    ctx.fillText(truncateSingleLine(ctx, col2.sub, colW - 32), c2X, stripY + 68);

    // Column 3: - Gastos
    const c3X = x + colW * 2 + 18;
    ctx.fillStyle = '#BE123C';
    ctx.font = `800 10.5px ${FONT_SANS}`;
    ctx.fillText(col3.label, c3X, stripY + 23);

    ctx.fillStyle = '#BE123C';
    ctx.font = `900 20px ${FONT_SANS}`;
    ctx.fillText(col3.value, c3X, stripY + 49);

    ctx.fillStyle = '#E11D48';
    ctx.font = `600 11px ${FONT_SANS}`;
    ctx.fillText(truncateSingleLine(ctx, col3.sub, colW - 32), c3X, stripY + 68);

    return stripY + stripH;
}

function drawFooter(
    ctx: CanvasRenderingContext2D,
    cardX: number,
    cardW: number,
    padX: number,
    footerY: number
) {
    const leftX = cardX + padX;
    const rightX = cardX + cardW - padX;

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(leftX, footerY - 18);
    ctx.lineTo(rightX, footerY - 18);
    ctx.stroke();

    // Small orange brand square
    drawRoundedRect(ctx, leftX, footerY - 8, 8, 8, 2);
    ctx.fillStyle = BRAND_ORANGE;
    ctx.fill();

    ctx.fillStyle = '#64748B';
    ctx.font = `700 11px ${FONT_SANS}`;
    ctx.fillText('CarMD • Diagnóstico Mecánico Automotriz  |  Control de Efectivo', leftX + 14, footerY);

    const generatedAt = new Date().toLocaleString('es-MX', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748B';
    ctx.font = `600 11px ${FONT_SANS}`;
    ctx.fillText(`Generado: ${generatedAt}`, rightX, footerY);
    ctx.textAlign = 'left';
}

function canvasToPngOutput(
    canvas: HTMLCanvasElement,
    filename: string
): Promise<{ blob: Blob; dataUrl: string; filename: string }> {
    return new Promise((resolve, reject) => {
        const dataUrl = canvas.toDataURL('image/png');
        canvas.toBlob((blob) => {
            if (!blob) {
                reject(new Error('No se pudo generar la imagen PNG'));
                return;
            }
            resolve({ blob, dataUrl, filename });
        }, 'image/png');
    });
}

/**
 * Renders an Ultra-HD (3x Retina) Editorial PNG Summary Card for the Daily Cash Cut.
 */
export async function generateDailyReportImage(
    day: CajaDaySummary
): Promise<{ blob: Blob; dataUrl: string; filename: string }> {
    const logoImg = await loadCarMDLogo();

    const SCALE = 3;
    const W = 780;
    const OUTER_MARGIN = 18;
    const CARD_W = W - OUTER_MARGIN * 2;
    const PAD_X = 28;
    const INNER_W = CARD_W - PAD_X * 2;

    const cobros = day.movements.filter(m => m.type === 'COBRO').slice().reverse();
    const gastos = day.movements.filter(m => m.type === 'GASTO').slice().reverse();

    const measureCanvas = document.createElement('canvas');
    const mCtx = measureCanvas.getContext('2d')!;

    // Header + Hero Block heights
    const HEADER_BLOCK_H = 106; // from cardY to dividerY
    const HERO_BLOCK_H = 92 + 12 + 84; // 188

    let contentH = HEADER_BLOCK_H + 20 + HERO_BLOCK_H;

    // Optional Adjustment Box
    let adjustmentLines: string[] = [];
    let adjustmentBoxH = 0;
    if (day.isAdjusted) {
        mCtx.font = `600 12.5px ${FONT_SANS}`;
        const detail = day.carryoverFromDate
            ? `Corte anterior ${formatMXN(day.autoInitial)} → Fijada en ${formatMXN(day.effectiveInitial)}  •  Motivo: ${day.adjustmentReason || 'Sin motivo'}`
            : `Apertura fijada en ${formatMXN(day.effectiveInitial)}  •  Motivo: ${day.adjustmentReason || 'Fondo inicial'}`;
        adjustmentLines = wrapTextLines(mCtx, detail, INNER_W - 36, 3);
        adjustmentBoxH = 40 + adjustmentLines.length * 17;
        contentH += 14 + adjustmentBoxH;
    }

    // Measure Ledger Table Cards
    const measureLedgerTable = (items: CajaMovement[]): number => {
        const tableHeaderH = 38;
        if (items.length === 0) {
            return tableHeaderH + 44;
        }
        let rowsH = 0;
        for (const item of items) {
            mCtx.font = `700 14px ${FONT_SANS}`;
            const conceptLines = wrapTextLines(mCtx, item.concept, INNER_W - 220, 2);
            const cleanedCar = cleanVehicleInfo(item.vehicleInfo);
            const hasCarLine = Boolean(item.vehiclePlate && cleanedCar);
            // Line 1+: concept; Meta row: pills; optional extra line if vehicle description is long
            const rowH = 22 + conceptLines.length * 18 + 24 + (hasCarLine ? 17 : 0);
            rowsH += rowH;
        }
        return tableHeaderH + rowsH;
    };

    const cobrosTableH = measureLedgerTable(cobros);
    const gastosTableH = measureLedgerTable(gastos);
    contentH += 18 + cobrosTableH + 16 + gastosTableH;

    // Optional Closing Notes
    let notesLines: string[] = [];
    let notesBoxH = 0;
    if (day.closingNotes) {
        mCtx.font = `500 12.5px ${FONT_SANS}`;
        notesLines = wrapTextLines(mCtx, day.closingNotes, INNER_W - 32, 3);
        notesBoxH = 40 + notesLines.length * 17;
        contentH += 16 + notesBoxH;
    }

    const FOOTER_BLOCK_H = 52;
    const CARD_H = contentH + FOOTER_BLOCK_H;
    const TOTAL_H = CARD_H + OUTER_MARGIN * 2;

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(W * SCALE);
    canvas.height = Math.round(TOTAL_H * SCALE);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(SCALE, SCALE);

    // Subtle cool slate outer canvas backdrop
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(0, 0, W, TOTAL_H);

    const cardX = OUTER_MARGIN;
    const cardY = OUTER_MARGIN;

    // White sheet with clean border & subtle offset elevation
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.06)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    drawRoundedRect(ctx, cardX, cardY, CARD_W, CARD_H, 20);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();

    // Clip card for top brand bar so rounded corners are razor sharp
    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, CARD_W, CARD_H, 20);
    ctx.clip();
    ctx.fillStyle = BRAND_ORANGE;
    ctx.fillRect(cardX, cardY, CARD_W, 5);
    ctx.restore();

    // Outer 1px crisp card border
    drawRoundedRect(ctx, cardX, cardY, CARD_W, CARD_H, 20);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#E2E8F0';
    ctx.stroke();

    const leftX = cardX + PAD_X;

    // 1. Editorial Header
    const dividerY = drawEditorialHeader(ctx, logoImg, {
        cardX,
        cardY,
        cardW: CARD_W,
        padX: PAD_X,
        title: 'CORTE DE CAJA DIARIO',
        subtitleDate: formatSpanishDateLong(day.date),
        badgeText: day.status === 'CERRADA' ? 'CORTE CERRADO' : 'CAJA EN CURSO',
        isClosed: day.status === 'CERRADA',
    });

    let curY = dividerY + 20;

    // 2. Hero Financial Summary
    const initialSub = day.isAdjusted
        ? day.carryoverFromDate
            ? `Anterior: ${formatMXN(day.autoInitial)}`
            : 'Apertura manual'
        : day.carryoverFromDate
            ? `Del corte ${formatSpanishDateShort(day.carryoverFromDate)}`
            : 'Fondo de apertura';

    curY = drawFinancialHeroBlock(ctx, {
        x: leftX,
        y: curY,
        w: INNER_W,
        heroLabel: 'EFECTIVO DISPONIBLE EN CAJA',
        heroBalance: day.closingBalance,
        heroEquation: `${formatMXN(day.effectiveInitial)}  +  ${formatMXN(day.totalCobros)}  −  ${formatMXN(day.totalGastos)}`,
        col1: {
            label: day.isAdjusted ? 'CAJA INICIAL (AJUSTADA)' : 'CAJA INICIAL',
            value: formatMXN(day.effectiveInitial),
            sub: initialSub,
            isAdjusted: day.isAdjusted,
        },
        col2: {
            label: `+ COBROS (${cobros.length})`,
            value: `+${formatMXN(day.totalCobros)}`,
            sub: cobros.length === 1 ? '1 entrada registrada' : `${cobros.length} entradas registradas`,
        },
        col3: {
            label: `− GASTOS (${gastos.length})`,
            value: `-${formatMXN(day.totalGastos)}`,
            sub: gastos.length === 1 ? '1 salida registrada' : `${gastos.length} salidas registradas`,
        },
    });

    // 3. Optional Adjustment Banner
    if (day.isAdjusted && adjustmentBoxH > 0) {
        curY += 14;
        drawRoundedRect(ctx, leftX, curY, INNER_W, adjustmentBoxH, 12);
        ctx.fillStyle = '#FFFBEB';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#FDE68A';
        ctx.stroke();

        // Small amber indicator circle
        ctx.beginPath();
        ctx.arc(leftX + 18, curY + 18, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#D97706';
        ctx.fill();

        const who = day.adjustedBy ? ` · Registró: ${day.adjustedBy}` : '';
        ctx.fillStyle = '#92400E';
        ctx.font = `800 11px ${FONT_SANS}`;
        ctx.fillText(`Nota de ajuste en Caja Inicial${who}`, leftX + 28, curY + 22);

        ctx.fillStyle = '#78350F';
        ctx.font = `600 12.5px ${FONT_SANS}`;
        adjustmentLines.forEach((line, idx) => {
            ctx.fillText(line, leftX + 16, curY + 41 + idx * 17);
        });

        curY += adjustmentBoxH;
    }

    // 4. Enclosed Ledger Tables (Cobros & Gastos)
    const drawLedgerTable = (
        title: string,
        dotColor: string,
        amountColor: string,
        headerTintBg: string,
        items: CajaMovement[],
        totalAmount: number,
        isExpense: boolean
    ) => {
        const tableH = measureLedgerTable(items);
        curY += isExpense ? 16 : 18;

        // Enclosed table border & clip
        ctx.save();
        drawRoundedRect(ctx, leftX, curY, INNER_W, tableH, 14);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.clip();

        // Table Header Bar
        const headerH = 38;
        ctx.fillStyle = headerTintBg;
        ctx.fillRect(leftX, curY, INNER_W, headerH);

        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(leftX, curY + headerH + 0.5);
        ctx.lineTo(leftX + INNER_W, curY + headerH + 0.5);
        ctx.stroke();

        // Status dot + Title
        ctx.beginPath();
        ctx.arc(leftX + 18, curY + headerH / 2, 4, 0, Math.PI * 2);
        ctx.fillStyle = dotColor;
        ctx.fill();

        ctx.fillStyle = '#0F172A';
        ctx.font = `800 11.5px ${FONT_SANS}`;
        ctx.fillText(title, leftX + 29, curY + 23);

        const titleW = ctx.measureText(title).width;
        drawPill(ctx, leftX + 35 + titleW, curY + 9, String(items.length), {
            bg: '#FFFFFF',
            fg: '#334155',
            border: '#CBD5E1',
            font: `800 10.5px ${FONT_SANS}`,
            height: 20,
            radius: 10,
            padX: 8,
        });

        // Section Total on right
        ctx.textAlign = 'right';
        ctx.fillStyle = amountColor;
        ctx.font = `800 13px ${FONT_SANS}`;
        ctx.fillText(
            isExpense ? `-${formatMXN(totalAmount)}` : `+${formatMXN(totalAmount)}`,
            leftX + INNER_W - 16,
            curY + 24
        );
        ctx.textAlign = 'left';

        let rowY = curY + headerH;

        if (items.length === 0) {
            ctx.fillStyle = '#64748B';
            ctx.font = `500 12.5px ${FONT_SANS}`;
            ctx.fillText(
                isExpense
                    ? 'Sin gastos en efectivo registrados en este día.'
                    : 'Sin cobros en efectivo registrados en este día.',
                leftX + 18,
                rowY + 27
            );
        } else {
            items.forEach((item, idx) => {
                ctx.font = `700 14px ${FONT_SANS}`;
                const conceptLines = wrapTextLines(ctx, item.concept, INNER_W - 220, 2);
                const cleanedCar = cleanVehicleInfo(item.vehicleInfo);
                const hasCarLine = Boolean(item.vehiclePlate && cleanedCar);
                const rowH = 22 + conceptLines.length * 18 + 24 + (hasCarLine ? 17 : 0);

                if (idx % 2 === 1) {
                    ctx.fillStyle = '#F8FAFC';
                    ctx.fillRect(leftX, rowY, INNER_W, rowH);
                }

                // Time column
                ctx.fillStyle = '#64748B';
                ctx.font = `700 12px ${FONT_SANS}`;
                ctx.fillText(item.time || '--:--', leftX + 16, rowY + 24);

                // Concept
                const detailX = leftX + 68;
                ctx.fillStyle = '#0F172A';
                ctx.font = `700 14px ${FONT_SANS}`;
                conceptLines.forEach((line, lIdx) => {
                    ctx.fillText(line, detailX, rowY + 24 + lIdx * 18);
                });

                // Pills row (Category + Plate + Photo indicator)
                let pillX = detailX;
                const pillY = rowY + 14 + conceptLines.length * 18;

                if (item.category) {
                    const w = drawPill(ctx, pillX, pillY, item.category, {
                        bg: '#F1F5F9',
                        fg: '#475569',
                        border: '#E2E8F0',
                    });
                    pillX += w + 6;
                }

                if (item.vehiclePlate) {
                    const w = drawPill(ctx, pillX, pillY, `Placa ${item.vehiclePlate}`, {
                        bg: '#FFF7ED',
                        fg: '#C2410C',
                        border: '#FED7AA',
                        font: `800 10.5px ${FONT_SANS}`,
                    });
                    pillX += w + 6;
                }

                if (item.photoUrl) {
                    drawPill(ctx, pillX, pillY, 'Recibo con foto', {
                        bg: '#EFF6FF',
                        fg: '#1D4ED8',
                        border: '#BFDBFE',
                    });
                }

                // Clean full-width vehicle & client subtitle line (never mid-word cut!)
                if (hasCarLine) {
                    const carY = pillY + 33;
                    ctx.fillStyle = '#64748B';
                    ctx.font = `600 11.5px ${FONT_SANS}`;
                    ctx.fillText(
                        truncateSingleLine(ctx, cleanedCar, INNER_W - 190),
                        detailX,
                        carY
                    );
                }

                // Right-aligned Amount
                ctx.textAlign = 'right';
                ctx.fillStyle = amountColor;
                ctx.font = `800 15.5px ${FONT_SANS}`;
                ctx.fillText(
                    isExpense ? `-${formatMXN(item.amount)}` : `+${formatMXN(item.amount)}`,
                    leftX + INNER_W - 16,
                    rowY + 26
                );
                ctx.textAlign = 'left';

                // Row separator
                if (idx < items.length - 1) {
                    ctx.strokeStyle = '#F1F5F9';
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.moveTo(leftX + 16, rowY + rowH + 0.5);
                    ctx.lineTo(leftX + INNER_W - 16, rowY + rowH + 0.5);
                    ctx.stroke();
                }

                rowY += rowH;
            });
        }

        ctx.restore();

        // Crisp outer table border
        drawRoundedRect(ctx, leftX, curY, INNER_W, tableH, 14);
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#E2E8F0';
        ctx.stroke();

        curY += tableH;
    };

    drawLedgerTable(
        'COBROS EN EFECTIVO',
        '#10B981',
        '#047857',
        '#F0FDF4',
        cobros,
        day.totalCobros,
        false
    );

    drawLedgerTable(
        'GASTOS EN EFECTIVO',
        '#F43F5E',
        '#BE123C',
        '#FFF1F2',
        gastos,
        day.totalGastos,
        true
    );

    // 5. Optional Closing Observations
    if (day.closingNotes && notesBoxH > 0) {
        curY += 16;
        drawRoundedRect(ctx, leftX, curY, INNER_W, notesBoxH, 12);
        ctx.fillStyle = '#F8FAFC';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#E2E8F0';
        ctx.stroke();

        ctx.fillStyle = '#334155';
        ctx.font = `800 11px ${FONT_SANS}`;
        ctx.fillText('Observaciones del cierre', leftX + 16, curY + 21);

        ctx.fillStyle = '#475569';
        ctx.font = `500 12.5px ${FONT_SANS}`;
        notesLines.forEach((line, idx) => {
            ctx.fillText(line, leftX + 16, curY + 40 + idx * 17);
        });
        curY += notesBoxH;
    }

    // 6. Footer
    drawFooter(ctx, cardX, CARD_W, PAD_X, cardY + CARD_H - 18);

    return canvasToPngOutput(canvas, `Corte_Caja_CarMD_${day.date}.png`);
}

/**
 * Renders an Ultra-HD (3x Retina) Editorial PNG Summary Card for the Weekly Summary.
 */
export async function generateWeeklyReportImage(
    week: CajaWeekSummary
): Promise<{ blob: Blob; dataUrl: string; filename: string }> {
    const logoImg = await loadCarMDLogo();

    const SCALE = 3;
    const W = 780;
    const OUTER_MARGIN = 18;
    const CARD_W = W - OUTER_MARGIN * 2;
    const PAD_X = 28;
    const INNER_W = CARD_W - PAD_X * 2;

    const hasAdjustments =
        Math.abs(week.netIntraWeekAdjustments) >= 0.01 || week.adjustments.length > 0;

    const HEADER_BLOCK_H = 106;
    const HERO_BLOCK_H = 188;
    const TABLE_H = 38 + week.days.length * 40;
    const CAT_ROWS = Math.max(week.gastosByCategory.length, 1);
    const CAT_TABLE_H = 38 + CAT_ROWS * 36 + 6;
    const ADJ_H = hasAdjustments ? 44 + Math.max(week.adjustments.length, 1) * 22 : 0;
    const FOOTER_BLOCK_H = 52;

    const CARD_H =
        HEADER_BLOCK_H +
        20 +
        HERO_BLOCK_H +
        18 +
        TABLE_H +
        16 +
        CAT_TABLE_H +
        (hasAdjustments ? 16 + ADJ_H : 0) +
        FOOTER_BLOCK_H;
    const TOTAL_H = CARD_H + OUTER_MARGIN * 2;

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(W * SCALE);
    canvas.height = Math.round(TOTAL_H * SCALE);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(SCALE, SCALE);

    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(0, 0, W, TOTAL_H);

    const cardX = OUTER_MARGIN;
    const cardY = OUTER_MARGIN;
    const leftX = cardX + PAD_X;

    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.06)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    drawRoundedRect(ctx, cardX, cardY, CARD_W, CARD_H, 20);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, CARD_W, CARD_H, 20);
    ctx.clip();
    ctx.fillStyle = BRAND_ORANGE;
    ctx.fillRect(cardX, cardY, CARD_W, 5);
    ctx.restore();

    drawRoundedRect(ctx, cardX, cardY, CARD_W, CARD_H, 20);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#E2E8F0';
    ctx.stroke();

    // 1. Header
    const dividerY = drawEditorialHeader(ctx, logoImg, {
        cardX,
        cardY,
        cardW: CARD_W,
        padX: PAD_X,
        title: 'RESUMEN SEMANAL DE CAJA',
        subtitleDate: `${formatSpanishDateShort(week.weekStart)} al ${formatSpanishDateShort(week.weekEnd)}`,
        badgeText: 'REPORTE SEMANAL',
        isClosed: true,
    });

    let curY = dividerY + 20;

    // 2. Hero Block
    const adjNote =
        Math.abs(week.netIntraWeekAdjustments) >= 0.01
            ? `Ajustes en semana: ${week.netIntraWeekAdjustments > 0 ? '+' : ''}${formatMXN(week.netIntraWeekAdjustments)}`
            : `Apertura ${formatSpanishDateShort(week.weekStart)}`;

    const eqBase = `${formatMXN(week.openingBalance)} + ${formatMXN(week.totalCobros)} − ${formatMXN(week.totalGastos)}`;
    const heroEq =
        Math.abs(week.netIntraWeekAdjustments) >= 0.01
            ? `${eqBase} ${week.netIntraWeekAdjustments > 0 ? '+' : '−'} ${formatMXN(Math.abs(week.netIntraWeekAdjustments))}`
            : eqBase;

    curY = drawFinancialHeroBlock(ctx, {
        x: leftX,
        y: curY,
        w: INNER_W,
        heroLabel: 'EFECTIVO FINAL AL CIERRE DE SEMANA',
        heroBalance: week.closingBalance,
        heroEquation: heroEq,
        col1: {
            label: 'CAJA INICIAL SEMANA',
            value: formatMXN(week.openingBalance),
            sub: adjNote,
            isAdjusted: Math.abs(week.netIntraWeekAdjustments) >= 0.01,
        },
        col2: {
            label: '+ COBROS SEMANA',
            value: `+${formatMXN(week.totalCobros)}`,
            sub: 'Total entradas en efectivo',
        },
        col3: {
            label: '− GASTOS SEMANA',
            value: `-${formatMXN(week.totalGastos)}`,
            sub: 'Total salidas en efectivo',
        },
    });

    // 3. Enclosed Day-by-Day Table
    curY += 18;
    ctx.save();
    drawRoundedRect(ctx, leftX, curY, INNER_W, TABLE_H, 14);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.clip();

    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(leftX, curY, INNER_W, 38);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(leftX, curY + 38.5);
    ctx.lineTo(leftX + INNER_W, curY + 38.5);
    ctx.stroke();

    const colDay = leftX + 16;
    const colIni = leftX + 255;
    const colCob = leftX + 400;
    const colGas = leftX + 545;
    const colFin = leftX + INNER_W - 16;

    ctx.fillStyle = '#475569';
    ctx.font = `800 10.5px ${FONT_SANS}`;
    ctx.fillText('DÍA DE LA SEMANA', colDay, curY + 23);
    ctx.textAlign = 'right';
    ctx.fillText('CAJA INICIAL', colIni, curY + 23);
    ctx.fillText('+ COBROS', colCob, curY + 23);
    ctx.fillText('− GASTOS', colGas, curY + 23);
    ctx.fillText('CIERRE', colFin, curY + 23);
    ctx.textAlign = 'left';

    let rowY = curY + 38;
    week.days.forEach((d, idx) => {
        const hasActivity = d.movementsCount > 0 || d.isAdjusted;
        const rowH = 40;
        if (idx % 2 === 1) {
            ctx.fillStyle = '#F8FAFC';
            ctx.fillRect(leftX, rowY, INNER_W, rowH);
        }

        ctx.fillStyle = hasActivity ? '#0F172A' : '#94A3B8';
        ctx.font = `${hasActivity ? '700' : '500'} 13px ${FONT_SANS}`;
        const label = formatSpanishDateShort(d.date);
        ctx.fillText(label, colDay, rowY + 25);

        if (d.isAdjusted) {
            const lw = ctx.measureText(label).width;
            drawPill(ctx, colDay + lw + 8, rowY + 11, 'Ajuste', {
                bg: '#FFFBEB',
                fg: '#B45309',
                border: '#FDE68A',
                font: `800 9.5px ${FONT_SANS}`,
                height: 18,
                padX: 6,
            });
        }

        ctx.textAlign = 'right';
        ctx.fillStyle = hasActivity ? '#475569' : '#CBD5E1';
        ctx.font = `600 13px ${FONT_SANS}`;
        ctx.fillText(formatMXN(d.effectiveInitial), colIni, rowY + 25);

        ctx.fillStyle = d.totalCobros > 0 ? '#047857' : '#CBD5E1';
        ctx.font = `700 13px ${FONT_SANS}`;
        ctx.fillText(d.totalCobros > 0 ? `+${formatMXN(d.totalCobros)}` : '$0.00', colCob, rowY + 25);

        ctx.fillStyle = d.totalGastos > 0 ? '#BE123C' : '#CBD5E1';
        ctx.fillText(d.totalGastos > 0 ? `-${formatMXN(d.totalGastos)}` : '$0.00', colGas, rowY + 25);

        ctx.fillStyle = hasActivity ? '#0F172A' : '#94A3B8';
        ctx.font = `800 13px ${FONT_SANS}`;
        ctx.fillText(formatMXN(d.closingBalance), colFin, rowY + 25);
        ctx.textAlign = 'left';

        rowY += rowH;
    });

    ctx.restore();
    drawRoundedRect(ctx, leftX, curY, INNER_W, TABLE_H, 14);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#E2E8F0';
    ctx.stroke();

    curY += TABLE_H + 16;

    // 4. Enclosed Expenses by Category Card
    ctx.save();
    drawRoundedRect(ctx, leftX, curY, INNER_W, CAT_TABLE_H, 14);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.clip();

    ctx.fillStyle = '#FFF1F2';
    ctx.fillRect(leftX, curY, INNER_W, 38);
    ctx.strokeStyle = '#FECDD3';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(leftX, curY + 38.5);
    ctx.lineTo(leftX + INNER_W, curY + 38.5);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(leftX + 18, curY + 19, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#F43F5E';
    ctx.fill();

    ctx.fillStyle = '#0F172A';
    ctx.font = `800 11.5px ${FONT_SANS}`;
    ctx.fillText('DESGLOSE DE GASTOS POR CATEGORÍA', leftX + 29, curY + 23);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#BE123C';
    ctx.font = `800 13px ${FONT_SANS}`;
    ctx.fillText(`-${formatMXN(week.totalGastos)}`, leftX + INNER_W - 16, curY + 24);
    ctx.textAlign = 'left';

    let catY = curY + 38;
    if (week.gastosByCategory.length === 0) {
        ctx.fillStyle = '#64748B';
        ctx.font = `500 12.5px ${FONT_SANS}`;
        ctx.fillText('Sin gastos registrados en esta semana.', leftX + 18, catY + 24);
    } else {
        week.gastosByCategory.forEach((cat) => {
            const pct = week.totalGastos > 0 ? Math.round((cat.amount / week.totalGastos) * 100) : 0;
            ctx.fillStyle = '#1E293B';
            ctx.font = `700 13px ${FONT_SANS}`;
            ctx.fillText(`${cat.category} (${cat.count})`, leftX + 16, catY + 23);

            const barX = leftX + 320;
            const barW = 200;
            drawRoundedRect(ctx, barX, catY + 13, barW, 8, 4);
            ctx.fillStyle = '#F1F5F9';
            ctx.fill();
            if (pct > 0) {
                drawRoundedRect(ctx, barX, catY + 13, Math.max(8, (barW * pct) / 100), 8, 4);
                ctx.fillStyle = '#F43F5E';
                ctx.fill();
            }

            ctx.textAlign = 'right';
            ctx.fillStyle = '#BE123C';
            ctx.font = `800 13px ${FONT_SANS}`;
            ctx.fillText(`-${formatMXN(cat.amount)}`, leftX + INNER_W - 16, catY + 23);
            ctx.textAlign = 'left';
            catY += 36;
        });
    }

    ctx.restore();
    drawRoundedRect(ctx, leftX, curY, INNER_W, CAT_TABLE_H, 14);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#E2E8F0';
    ctx.stroke();

    curY += CAT_TABLE_H;

    // 5. Weekly Adjustments Audit Box
    if (hasAdjustments) {
        curY += 16;
        drawRoundedRect(ctx, leftX, curY, INNER_W, ADJ_H, 12);
        ctx.fillStyle = '#FFFBEB';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#FDE68A';
        ctx.stroke();

        ctx.fillStyle = '#92400E';
        ctx.font = `800 11px ${FONT_SANS}`;
        ctx.fillText('Ajustes manuales en Caja Inicial durante la semana', leftX + 16, curY + 21);

        ctx.fillStyle = '#78350F';
        ctx.font = `600 12px ${FONT_SANS}`;
        week.adjustments.forEach((a, i) => {
            const line = `${formatSpanishDateShort(a.date)}: ${formatMXN(a.previousAmount)} → ${formatMXN(a.newAmount)}  •  Motivo: ${a.reason || 'Sin motivo'}`;
            ctx.fillText(truncateSingleLine(ctx, line, INNER_W - 32), leftX + 16, curY + 41 + i * 22);
        });
    }

    // 6. Footer
    drawFooter(ctx, cardX, CARD_W, PAD_X, cardY + CARD_H - 18);

    return canvasToPngOutput(canvas, `Resumen_Semanal_Caja_CarMD_${week.weekStart}.png`);
}
