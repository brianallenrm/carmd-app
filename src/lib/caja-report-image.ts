import {
    CajaDaySummary,
    CajaMovement,
    CajaWeekSummary,
    formatMXN,
    formatSpanishDateLong,
    formatSpanishDateShort,
} from '@/types/caja';

/**
 * Generates formatted WhatsApp message text for a Daily Cash Cut (Corte Diario).
 */
export function buildDailyWhatsAppText(day: CajaDaySummary): string {
    const lines: string[] = [];
    const statusLabel = day.status === 'CERRADA' ? 'Corte Cerrado' : 'Corte del Día';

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
            const carTag = m.vehiclePlate ? ` [${m.vehiclePlate}]` : '';
            const timeTag = m.time ? `${m.time} · ` : '';
            lines.push(`• ${timeTag}${m.concept}${carTag}: *+${formatMXN(m.amount)}*`);
        }
    }

    if (gastos.length > 0) {
        lines.push('');
        lines.push(`*GASTOS DEL DÍA:*`);
        for (const m of gastos) {
            const carTag = m.vehiclePlate ? ` [${m.vehiclePlate}]` : '';
            const timeTag = m.time ? `${m.time} · ` : '';
            const photoIcon = m.photoUrl ? ' 📷' : '';
            lines.push(`• ${timeTag}${m.concept}${carTag}: *-${formatMXN(m.amount)}*${photoIcon}`);
        }
    }

    if (day.closingNotes) {
        lines.push('');
        lines.push(`📝 *Notas:* ${day.closingNotes}`);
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
// Canvas Drawing Helpers for High-DPI Branded Summary Cards
// ---------------------------------------------------------------------------

const FONT_SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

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
                    // Truncate last line with ellipsis
                    let last = lines[maxLines - 1];
                    while (last.length > 3 && ctx.measureText(`${last}…`).width > maxWidth) {
                        last = last.slice(0, -1);
                    }
                    lines[maxLines - 1] = `${last}…`;
                    return lines;
                }
            } else {
                // Single very long word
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
 * Renders a crisp, Retina-ready PNG Summary Card for the Daily Cash Cut.
 */
export async function generateDailyReportImage(
    day: CajaDaySummary
): Promise<{ blob: Blob; dataUrl: string; filename: string }> {
    const SCALE = 2.5;
    const W = 760;
    const PAD = 32;
    const INNER_W = W - PAD * 2;

    const cobros = day.movements.filter(m => m.type === 'COBRO').slice().reverse();
    const gastos = day.movements.filter(m => m.type === 'GASTO').slice().reverse();

    // Measure dynamic height first using a dummy context
    const measureCanvas = document.createElement('canvas');
    const mCtx = measureCanvas.getContext('2d')!;

    let totalHeight = 0;
    const HEADER_H = 126;
    const KPI_GRID_H = 204; // 2x2 KPI cards
    totalHeight += PAD + HEADER_H + 20 + KPI_GRID_H;

    // Adjustment box if edited
    let adjustmentLines: string[] = [];
    let adjustmentBoxH = 0;
    if (day.isAdjusted) {
        mCtx.font = `600 13px ${FONT_SANS}`;
        const reasonPrefix = day.carryoverFromDate
            ? `Ajustada de ${formatMXN(day.autoInitial)} → ${formatMXN(day.effectiveInitial)} • Motivo: ${day.adjustmentReason || 'Sin motivo'}`
            : `Apertura manual (${formatMXN(day.effectiveInitial)}) • Motivo: ${day.adjustmentReason || 'Fondo inicial'}`;
        adjustmentLines = wrapTextLines(mCtx, reasonPrefix, INNER_W - 44, 3);
        adjustmentBoxH = 44 + adjustmentLines.length * 18;
        totalHeight += 16 + adjustmentBoxH;
    }

    // Measure movement rows
    const measureSection = (items: CajaMovement[]) => {
        if (items.length === 0) return 86; // Header + empty state row
        let h = 42; // section header
        mCtx.font = `600 14px ${FONT_SANS}`;
        for (const item of items) {
            const lines = wrapTextLines(mCtx, item.concept, INNER_W - 210, 2);
            const hasMeta = Boolean(item.vehiclePlate || item.category || item.photoUrl);
            const rowH = Math.max(52, 20 + lines.length * 18 + (hasMeta ? 18 : 0));
            h += rowH;
        }
        return h + 8;
    };

    const cobrosH = measureSection(cobros);
    const gastosH = measureSection(gastos);
    totalHeight += 22 + cobrosH + 18 + gastosH;

    // Closing notes
    let notesLines: string[] = [];
    let notesBoxH = 0;
    if (day.closingNotes) {
        mCtx.font = `500 13px ${FONT_SANS}`;
        notesLines = wrapTextLines(mCtx, day.closingNotes, INNER_W - 36, 3);
        notesBoxH = 44 + notesLines.length * 18;
        totalHeight += 16 + notesBoxH;
    }

    const FOOTER_H = 54;
    totalHeight += 20 + FOOTER_H + PAD;

    // Create high-DPI canvas
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(W * SCALE);
    canvas.height = Math.round(totalHeight * SCALE);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(SCALE, SCALE);

    // Outer background
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(0, 0, W, totalHeight);

    // Main card container
    const cardX = 16;
    const cardY = 16;
    const cardW = W - 32;
    const cardH = totalHeight - 32;

    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();

    // Top Header Banner (Dark Slate + CarMD Orange Stripe)
    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, HEADER_H, 24);
    ctx.clip();
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(cardX, cardY, cardW, HEADER_H);
    // Square off bottom corners of header
    ctx.fillRect(cardX, cardY + HEADER_H - 24, cardW, 24);
    // Orange top bar
    ctx.fillStyle = '#F16315';
    ctx.fillRect(cardX, cardY, cardW, 6);
    ctx.restore();

    // Brand Pill
    drawRoundedRect(ctx, PAD, cardY + 24, 38, 38, 10);
    ctx.fillStyle = '#F16315';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 18px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('$', PAD + 19, cardY + 49);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#F8FAFC';
    ctx.font = `900 22px ${FONT_SANS}`;
    ctx.fillText('CONTROL DE CAJA • TALLER', PAD + 50, cardY + 43);

    ctx.fillStyle = '#94A3B8';
    ctx.font = `700 11px ${FONT_SANS}`;
    ctx.fillText('CARMD OS  •  REPORTE DE EFECTIVO DIARIO', PAD + 50, cardY + 61);

    // Date & Status Pill inside header
    ctx.fillStyle = '#E2E8F0';
    ctx.font = `700 15px ${FONT_SANS}`;
    ctx.fillText(formatSpanishDateLong(day.date), PAD, cardY + 100);

    const badgeLabel = day.status === 'CERRADA' ? 'CORTE CERRADO' : 'CAJA EN CURSO';
    ctx.font = `800 11px ${FONT_SANS}`;
    const badgeW = ctx.measureText(badgeLabel).width + 24;
    const badgeX = W - PAD - badgeW;
    drawRoundedRect(ctx, badgeX, cardY + 82, badgeW, 26, 13);
    ctx.fillStyle = day.status === 'CERRADA' ? '#10B981' : '#F16315';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.fillText(badgeLabel, badgeX + badgeW / 2, cardY + 99);
    ctx.textAlign = 'left';

    let curY = cardY + HEADER_H + 20;

    // 2x2 KPI Grid
    const gap = 14;
    const boxW = (INNER_W - gap) / 2;
    const boxH = 95;

    const kpis = [
        {
            x: PAD,
            y: curY,
            bg: '#F8FAFC',
            border: day.isAdjusted ? '#FCD34D' : '#E2E8F0',
            label: day.isAdjusted ? 'CAJA INICIAL (EDITADA)' : 'CAJA INICIAL',
            labelColor: day.isAdjusted ? '#B45309' : '#64748B',
            value: formatMXN(day.effectiveInitial),
            valueColor: '#0F172A',
            sub: day.carryoverFromDate && !day.isAdjusted
                ? `Viene del corte ${formatSpanishDateShort(day.carryoverFromDate)}`
                : day.isAdjusted && day.carryoverFromDate
                    ? `Corte anterior: ${formatMXN(day.autoInitial)}`
                    : 'Efectivo de apertura',
            subColor: '#94A3B8',
        },
        {
            x: PAD + boxW + gap,
            y: curY,
            bg: '#ECFDF5',
            border: '#A7F3D0',
            label: `+ COBROS (${cobros.length})`,
            labelColor: '#059669',
            value: `+${formatMXN(day.totalCobros)}`,
            valueColor: '#047857',
            sub: 'Entradas de efectivo',
            subColor: '#10B981',
        },
        {
            x: PAD,
            y: curY + boxH + gap,
            bg: '#FFF1F2',
            border: '#FECDD3',
            label: `- GASTOS (${gastos.length})`,
            labelColor: '#E11D48',
            value: `-${formatMXN(day.totalGastos)}`,
            valueColor: '#BE123C',
            sub: 'Salidas y compras en efectivo',
            subColor: '#F43F5E',
        },
        {
            x: PAD + boxW + gap,
            y: curY + boxH + gap,
            bg: '#0F172A',
            border: '#0F172A',
            label: 'EFECTIVO FINAL EN CAJA',
            labelColor: '#FB923C',
            value: formatMXN(day.closingBalance),
            valueColor: '#FFFFFF',
            sub: 'Inicial + Cobros − Gastos',
            subColor: '#94A3B8',
        },
    ];

    for (const k of kpis) {
        drawRoundedRect(ctx, k.x, k.y, boxW, boxH, 16);
        ctx.fillStyle = k.bg;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = k.border;
        ctx.stroke();

        ctx.fillStyle = k.labelColor;
        ctx.font = `800 11px ${FONT_SANS}`;
        ctx.fillText(k.label, k.x + 18, k.y + 24);

        ctx.fillStyle = k.valueColor;
        ctx.font = `900 26px ${FONT_SANS}`;
        ctx.fillText(k.value, k.x + 18, k.y + 57);

        ctx.fillStyle = k.subColor;
        ctx.font = `600 11px ${FONT_SANS}`;
        ctx.fillText(k.sub, k.x + 18, k.y + 78);
    }

    curY += KPI_GRID_H;

    // Optional Adjustment Explanation Box
    if (day.isAdjusted && adjustmentBoxH > 0) {
        curY += 16;
        drawRoundedRect(ctx, PAD, curY, INNER_W, adjustmentBoxH, 14);
        ctx.fillStyle = '#FFFBEB';
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = '#FDE68A';
        ctx.stroke();

        ctx.fillStyle = '#B45309';
        ctx.font = `800 11px ${FONT_SANS}`;
        const who = day.adjustedBy ? ` (${day.adjustedBy})` : '';
        ctx.fillText(`NOTA DE AJUSTE EN CAJA INICIAL${who.toUpperCase()}:`, PAD + 16, curY + 22);

        ctx.fillStyle = '#78350F';
        ctx.font = `600 13px ${FONT_SANS}`;
        adjustmentLines.forEach((line, i) => {
            ctx.fillText(line, PAD + 16, curY + 42 + i * 18);
        });

        curY += adjustmentBoxH;
    }

    // Draw Movement Sections (Cobros, then Gastos)
    const drawSection = (
        title: string,
        accentColor: string,
        badgeBg: string,
        items: CajaMovement[],
        isExpense: boolean
    ) => {
        curY += 20;
        // Section header bar
        drawRoundedRect(ctx, PAD, curY, INNER_W, 34, 10);
        ctx.fillStyle = badgeBg;
        ctx.fill();

        ctx.fillStyle = accentColor;
        ctx.font = `900 12px ${FONT_SANS}`;
        ctx.fillText(`${title} (${items.length})`, PAD + 14, curY + 21);

        const totalVal = isExpense ? `-${formatMXN(day.totalGastos)}` : `+${formatMXN(day.totalCobros)}`;
        ctx.textAlign = 'right';
        ctx.fillText(totalVal, PAD + INNER_W - 14, curY + 21);
        ctx.textAlign = 'left';

        curY += 40;

        if (items.length === 0) {
            drawRoundedRect(ctx, PAD, curY, INNER_W, 40, 10);
            ctx.fillStyle = '#F8FAFC';
            ctx.fill();
            ctx.fillStyle = '#94A3B8';
            ctx.font = `600 13px ${FONT_SANS}`;
            ctx.fillText(
                isExpense ? 'Sin gastos registrados en este día.' : 'Sin cobros registrados en este día.',
                PAD + 14,
                curY + 25
            );
            curY += 46;
            return;
        }

        items.forEach((item, idx) => {
            ctx.font = `600 14px ${FONT_SANS}`;
            const conceptLines = wrapTextLines(ctx, item.concept, INNER_W - 210, 2);
            const hasMeta = Boolean(item.vehiclePlate || item.category || item.photoUrl);
            const rowH = Math.max(52, 20 + conceptLines.length * 18 + (hasMeta ? 18 : 0));

            if (idx % 2 === 1) {
                drawRoundedRect(ctx, PAD, curY, INNER_W, rowH, 10);
                ctx.fillStyle = '#F8FAFC';
                ctx.fill();
            }

            // Time pill
            ctx.fillStyle = '#64748B';
            ctx.font = `700 12px ${FONT_SANS}`;
            ctx.fillText(item.time || '--:--', PAD + 10, curY + 24);

            // Concept lines
            ctx.fillStyle = '#0F172A';
            ctx.font = `700 14px ${FONT_SANS}`;
            conceptLines.forEach((line, lIdx) => {
                ctx.fillText(line, PAD + 62, curY + 24 + lIdx * 18);
            });

            // Metadata tags (Category, Vehicle Plate, Photo badge)
            if (hasMeta) {
                const metaY = curY + 24 + conceptLines.length * 18;
                const metaParts: string[] = [];
                if (item.category) metaParts.push(item.category);
                if (item.vehiclePlate) {
                    metaParts.push(
                        item.vehicleInfo
                            ? `Auto: ${item.vehiclePlate} (${item.vehicleInfo.slice(0, 26)})`
                            : `Placa: ${item.vehiclePlate}`
                    );
                }
                if (item.photoUrl) metaParts.push('Recibo con foto');

                ctx.fillStyle = '#64748B';
                ctx.font = `600 11px ${FONT_SANS}`;
                ctx.fillText(metaParts.join('  •  '), PAD + 62, metaY);
            }

            // Amount on right
            ctx.textAlign = 'right';
            ctx.fillStyle = accentColor;
            ctx.font = `800 15px ${FONT_SANS}`;
            const amtStr = isExpense ? `-${formatMXN(item.amount)}` : `+${formatMXN(item.amount)}`;
            ctx.fillText(amtStr, PAD + INNER_W - 12, curY + 26);
            ctx.textAlign = 'left';

            // Subtle divider
            if (idx < items.length - 1) {
                ctx.strokeStyle = '#F1F5F9';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(PAD + 10, curY + rowH);
                ctx.lineTo(PAD + INNER_W - 10, curY + rowH);
                ctx.stroke();
            }

            curY += rowH;
        });

        curY += 6;
    };

    drawSection('COBROS EN EFECTIVO', '#047857', '#ECFDF5', cobros, false);
    drawSection('GASTOS EN EFECTIVO', '#BE123C', '#FFF1F2', gastos, true);

    // Optional closing notes
    if (day.closingNotes && notesBoxH > 0) {
        curY += 14;
        drawRoundedRect(ctx, PAD, curY, INNER_W, notesBoxH, 12);
        ctx.fillStyle = '#F8FAFC';
        ctx.fill();
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#475569';
        ctx.font = `800 11px ${FONT_SANS}`;
        ctx.fillText('OBSERVACIONES DEL CORTE:', PAD + 14, curY + 22);

        ctx.fillStyle = '#1E293B';
        ctx.font = `500 13px ${FONT_SANS}`;
        notesLines.forEach((line, i) => {
            ctx.fillText(line, PAD + 14, curY + 42 + i * 18);
        });
        curY += notesBoxH;
    }

    // Footer
    const footerY = totalHeight - PAD - 22;
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD, footerY - 16);
    ctx.lineTo(W - PAD, footerY - 16);
    ctx.stroke();

    ctx.fillStyle = '#94A3B8';
    ctx.font = `700 11px ${FONT_SANS}`;
    ctx.fillText('CarMD OS • Control de Efectivo en Taller', PAD, footerY);

    const generatedAt = new Date().toLocaleString('es-MX', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
    ctx.textAlign = 'right';
    ctx.fillText(`Generado: ${generatedAt}`, W - PAD, footerY);
    ctx.textAlign = 'left';

    return canvasToPngOutput(canvas, `Corte_Caja_CarMD_${day.date}.png`);
}

/**
 * Renders a crisp, Retina-ready PNG Summary Card for the Weekly Summary (Resumen Semanal).
 */
export async function generateWeeklyReportImage(
    week: CajaWeekSummary
): Promise<{ blob: Blob; dataUrl: string; filename: string }> {
    const SCALE = 2.5;
    const W = 760;
    const PAD = 32;
    const INNER_W = W - PAD * 2;

    const hasAdjustments = Math.abs(week.netIntraWeekAdjustments) >= 0.01 || week.adjustments.length > 0;
    const HEADER_H = 126;
    const KPI_GRID_H = 204;
    const TABLE_H = 44 + week.days.length * 42 + 12;
    const CAT_ROWS = Math.max(week.gastosByCategory.length, 1);
    const CAT_SECTION_H = 48 + CAT_ROWS * 34 + 12;
    const ADJ_SECTION_H = hasAdjustments ? 50 + Math.max(week.adjustments.length, 1) * 26 : 0;
    const FOOTER_H = 56;

    const totalHeight =
        PAD +
        HEADER_H +
        20 +
        KPI_GRID_H +
        24 +
        TABLE_H +
        20 +
        CAT_SECTION_H +
        (hasAdjustments ? 18 + ADJ_SECTION_H : 0) +
        20 +
        FOOTER_H +
        PAD;

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(W * SCALE);
    canvas.height = Math.round(totalHeight * SCALE);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(SCALE, SCALE);

    // Outer background
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(0, 0, W, totalHeight);

    const cardX = 16;
    const cardY = 16;
    const cardW = W - 32;
    const cardH = totalHeight - 32;

    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();

    // Header
    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, HEADER_H, 24);
    ctx.clip();
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(cardX, cardY, cardW, HEADER_H);
    ctx.fillStyle = '#F16315';
    ctx.fillRect(cardX, cardY, cardW, 6);
    ctx.restore();

    drawRoundedRect(ctx, PAD, cardY + 24, 38, 38, 10);
    ctx.fillStyle = '#F16315';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 18px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('$', PAD + 19, cardY + 49);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#F8FAFC';
    ctx.font = `900 22px ${FONT_SANS}`;
    ctx.fillText('RESUMEN SEMANAL DE CAJA', PAD + 50, cardY + 43);

    ctx.fillStyle = '#94A3B8';
    ctx.font = `700 11px ${FONT_SANS}`;
    ctx.fillText('CARMD OS  •  CONTROL DE EFECTIVO DEL TALLER', PAD + 50, cardY + 61);

    ctx.fillStyle = '#E2E8F0';
    ctx.font = `700 15px ${FONT_SANS}`;
    ctx.fillText(
        `Semana: ${formatSpanishDateShort(week.weekStart)} al ${formatSpanishDateShort(week.weekEnd)}`,
        PAD,
        cardY + 100
    );

    const badgeLabel = 'CORTE SEMANAL';
    ctx.font = `800 11px ${FONT_SANS}`;
    const badgeW = ctx.measureText(badgeLabel).width + 24;
    const badgeX = W - PAD - badgeW;
    drawRoundedRect(ctx, badgeX, cardY + 82, badgeW, 26, 13);
    ctx.fillStyle = '#F16315';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.fillText(badgeLabel, badgeX + badgeW / 2, cardY + 99);
    ctx.textAlign = 'left';

    let curY = cardY + HEADER_H + 20;

    // 2x2 KPIs
    const gap = 14;
    const boxW = (INNER_W - gap) / 2;
    const boxH = 95;

    const adjSub =
        Math.abs(week.netIntraWeekAdjustments) >= 0.01
            ? `Ajustes en semana: ${week.netIntraWeekAdjustments > 0 ? '+' : ''}${formatMXN(week.netIntraWeekAdjustments)}`
            : 'Sin ajustes extraordinarios';

    const kpis = [
        {
            x: PAD,
            y: curY,
            bg: '#F8FAFC',
            border: '#E2E8F0',
            label: 'CAJA INICIAL SEMANA',
            labelColor: '#64748B',
            value: formatMXN(week.openingBalance),
            valueColor: '#0F172A',
            sub: adjSub,
            subColor: Math.abs(week.netIntraWeekAdjustments) >= 0.01 ? '#B45309' : '#94A3B8',
        },
        {
            x: PAD + boxW + gap,
            y: curY,
            bg: '#ECFDF5',
            border: '#A7F3D0',
            label: '+ TOTAL COBROS SEMANA',
            labelColor: '#059669',
            value: `+${formatMXN(week.totalCobros)}`,
            valueColor: '#047857',
            sub: 'Total entradas en efectivo',
            subColor: '#10B981',
        },
        {
            x: PAD,
            y: curY + boxH + gap,
            bg: '#FFF1F2',
            border: '#FECDD3',
            label: '- TOTAL GASTOS SEMANA',
            labelColor: '#E11D48',
            value: `-${formatMXN(week.totalGastos)}`,
            valueColor: '#BE123C',
            sub: 'Total salidas en efectivo',
            subColor: '#F43F5E',
        },
        {
            x: PAD + boxW + gap,
            y: curY + boxH + gap,
            bg: '#0F172A',
            border: '#0F172A',
            label: 'EFECTIVO FINAL EN CAJA',
            labelColor: '#FB923C',
            value: formatMXN(week.closingBalance),
            valueColor: '#FFFFFF',
            sub: 'Saldo disponible al cierre',
            subColor: '#94A3B8',
        },
    ];

    for (const k of kpis) {
        drawRoundedRect(ctx, k.x, k.y, boxW, boxH, 16);
        ctx.fillStyle = k.bg;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = k.border;
        ctx.stroke();

        ctx.fillStyle = k.labelColor;
        ctx.font = `800 11px ${FONT_SANS}`;
        ctx.fillText(k.label, k.x + 18, k.y + 24);

        ctx.fillStyle = k.valueColor;
        ctx.font = `900 26px ${FONT_SANS}`;
        ctx.fillText(k.value, k.x + 18, k.y + 57);

        ctx.fillStyle = k.subColor;
        ctx.font = `600 11px ${FONT_SANS}`;
        ctx.fillText(k.sub, k.x + 18, k.y + 78);
    }

    curY += KPI_GRID_H + 24;

    // Day-by-day Table Header
    drawRoundedRect(ctx, PAD, curY, INNER_W, 36, 10);
    ctx.fillStyle = '#F1F5F9';
    ctx.fill();

    const colDay = PAD + 14;
    const colIni = PAD + 250;
    const colCob = PAD + 395;
    const colGas = PAD + 540;
    const colFin = PAD + INNER_W - 14;

    ctx.fillStyle = '#475569';
    ctx.font = `800 11px ${FONT_SANS}`;
    ctx.fillText('DÍA', colDay, curY + 22);
    ctx.textAlign = 'right';
    ctx.fillText('INICIAL', colIni, curY + 22);
    ctx.fillText('+ COBROS', colCob, curY + 22);
    ctx.fillText('- GASTOS', colGas, curY + 22);
    ctx.fillText('CIERRE', colFin, curY + 22);
    ctx.textAlign = 'left';

    curY += 42;

    week.days.forEach((d, idx) => {
        const hasActivity = d.movementsCount > 0 || d.isAdjusted;
        const rowH = 40;
        if (idx % 2 === 1) {
            drawRoundedRect(ctx, PAD, curY, INNER_W, rowH, 8);
            ctx.fillStyle = '#F8FAFC';
            ctx.fill();
        }

        ctx.fillStyle = hasActivity ? '#0F172A' : '#94A3B8';
        ctx.font = `${hasActivity ? '700' : '500'} 13px ${FONT_SANS}`;
        const adjMark = d.isAdjusted ? ' *' : '';
        ctx.fillText(`${formatSpanishDateShort(d.date)}${adjMark}`, colDay, curY + 25);

        ctx.textAlign = 'right';
        ctx.fillStyle = hasActivity ? '#475569' : '#CBD5E1';
        ctx.font = `600 13px ${FONT_SANS}`;
        ctx.fillText(formatMXN(d.effectiveInitial), colIni, curY + 25);

        ctx.fillStyle = d.totalCobros > 0 ? '#047857' : '#CBD5E1';
        ctx.font = `700 13px ${FONT_SANS}`;
        ctx.fillText(d.totalCobros > 0 ? `+${formatMXN(d.totalCobros)}` : '$0.00', colCob, curY + 25);

        ctx.fillStyle = d.totalGastos > 0 ? '#BE123C' : '#CBD5E1';
        ctx.fillText(d.totalGastos > 0 ? `-${formatMXN(d.totalGastos)}` : '$0.00', colGas, curY + 25);

        ctx.fillStyle = hasActivity ? '#0F172A' : '#94A3B8';
        ctx.font = `800 13px ${FONT_SANS}`;
        ctx.fillText(formatMXN(d.closingBalance), colFin, curY + 25);
        ctx.textAlign = 'left';

        curY += 42;
    });

    curY += 16;

    // Expenses by Category Section
    drawRoundedRect(ctx, PAD, curY, INNER_W, 34, 10);
    ctx.fillStyle = '#FFF1F2';
    ctx.fill();
    ctx.fillStyle = '#BE123C';
    ctx.font = `900 12px ${FONT_SANS}`;
    ctx.fillText('RESUMEN DE GASTOS POR CATEGORÍA', PAD + 14, curY + 21);
    ctx.textAlign = 'right';
    ctx.fillText(`-${formatMXN(week.totalGastos)}`, PAD + INNER_W - 14, curY + 21);
    ctx.textAlign = 'left';

    curY += 42;

    if (week.gastosByCategory.length === 0) {
        ctx.fillStyle = '#94A3B8';
        ctx.font = `600 13px ${FONT_SANS}`;
        ctx.fillText('Sin gastos registrados en esta semana.', PAD + 14, curY + 20);
        curY += 34;
    } else {
        for (const cat of week.gastosByCategory) {
            const pct = week.totalGastos > 0 ? Math.round((cat.amount / week.totalGastos) * 100) : 0;
            ctx.fillStyle = '#1E293B';
            ctx.font = `700 13px ${FONT_SANS}`;
            ctx.fillText(`${cat.category} (${cat.count})`, PAD + 14, curY + 20);

            // Progress bar
            const barX = PAD + 310;
            const barW = 210;
            drawRoundedRect(ctx, barX, curY + 10, barW, 10, 5);
            ctx.fillStyle = '#F1F5F9';
            ctx.fill();
            if (pct > 0) {
                drawRoundedRect(ctx, barX, curY + 10, Math.max(10, (barW * pct) / 100), 10, 5);
                ctx.fillStyle = '#F43F5E';
                ctx.fill();
            }

            ctx.textAlign = 'right';
            ctx.fillStyle = '#BE123C';
            ctx.font = `800 13px ${FONT_SANS}`;
            ctx.fillText(`-${formatMXN(cat.amount)}`, PAD + INNER_W - 14, curY + 20);
            ctx.textAlign = 'left';
            curY += 34;
        }
    }

    // Optional adjustments box
    if (hasAdjustments) {
        curY += 14;
        drawRoundedRect(ctx, PAD, curY, INNER_W, ADJ_SECTION_H, 12);
        ctx.fillStyle = '#FFFBEB';
        ctx.fill();
        ctx.strokeStyle = '#FDE68A';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#B45309';
        ctx.font = `800 11px ${FONT_SANS}`;
        ctx.fillText('* AJUSTES / EDICIONES DE CAJA INICIAL EN LA SEMANA:', PAD + 14, curY + 22);

        ctx.fillStyle = '#78350F';
        ctx.font = `600 12px ${FONT_SANS}`;
        week.adjustments.forEach((a, i) => {
            const line = `${formatSpanishDateShort(a.date)}: ${formatMXN(a.previousAmount)} → ${formatMXN(a.newAmount)} • Motivo: ${a.reason || 'Sin motivo'}`;
            const truncated = line.length > 92 ? `${line.slice(0, 90)}…` : line;
            ctx.fillText(truncated, PAD + 14, curY + 44 + i * 24);
        });
    }

    // Footer
    const footerY = totalHeight - PAD - 22;
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD, footerY - 16);
    ctx.lineTo(W - PAD, footerY - 16);
    ctx.stroke();

    ctx.fillStyle = '#94A3B8';
    ctx.font = `700 11px ${FONT_SANS}`;
    ctx.fillText('CarMD OS • Control Semanal de Efectivo', PAD, footerY);

    const generatedAt = new Date().toLocaleString('es-MX', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
    ctx.textAlign = 'right';
    ctx.fillText(`Generado: ${generatedAt}`, W - PAD, footerY);
    ctx.textAlign = 'left';

    return canvasToPngOutput(canvas, `Resumen_Semanal_Caja_CarMD_${week.weekStart}.png`);
}
