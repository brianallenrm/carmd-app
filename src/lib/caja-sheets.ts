import { GoogleSpreadsheetWorksheet } from 'google-spreadsheet';
import { getInventoryDoc } from './google-sheets';
import { GOOGLE_SHEETS_CONFIG } from './constants';
import {
    CajaAdjustmentEntry,
    CajaDayStatus,
    CajaDaySummary,
    CajaMovement,
    CajaMovementType,
    CajaWeekSummary,
    getMexicoDateString,
    getMexicoTimeString,
    getWeekRangeForDate,
} from '@/types/caja';

export const CAJA_MOVIMIENTOS_HEADERS = [
    'ID',
    'Fecha',
    'Hora',
    'Timestamp',
    'Tipo',
    'Categoria',
    'Concepto',
    'Monto',
    'Placa_Vehiculo',
    'Info_Vehiculo',
    'Foto_URL',
    'Registrado_Por',
    'Notas_Edicion',
];

export const CAJA_DIARIA_HEADERS = [
    'Fecha',
    'Caja_Inicial_Auto',
    'Caja_Inicial_Manual',
    'Motivo_Ajuste',
    'Ajustado_Por',
    'Fecha_Ajuste',
    'Estado',
    'Notas_Corte',
    'Cerrado_Por',
    'Hora_Cierre',
    'Historial_Ajustes_JSON',
];

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

const parseOptionalNumber = (val: any): number | null => {
    if (val === undefined || val === null) return null;
    const str = String(val).trim();
    if (!str) return null;
    const cleaned = str.replace(/[^0-9.-]/g, '');
    if (!cleaned) return null;
    const num = parseFloat(cleaned);
    return Number.isFinite(num) ? round2(num) : null;
};

const parseAmount = (val: any): number => {
    const n = parseOptionalNumber(val);
    return n !== null ? n : 0;
};

interface RawDayRecord {
    date: string;
    autoInitialSaved: number | null;
    manualInitial: number | null;
    adjustmentReason: string;
    adjustedBy: string;
    adjustedAt: string;
    status: CajaDayStatus;
    closingNotes: string;
    closedBy: string;
    closedAt: string;
    adjustmentHistory: CajaAdjustmentEntry[];
}

export async function getOrCreateCajaSheets(): Promise<{
    movSheet: GoogleSpreadsheetWorksheet;
    daySheet: GoogleSpreadsheetWorksheet;
}> {
    const doc = await getInventoryDoc();
    const movTabName = GOOGLE_SHEETS_CONFIG.INVENTORY.CAJA_MOVIMIENTOS_TAB || 'CAJA_MOVIMIENTOS';
    const dayTabName = GOOGLE_SHEETS_CONFIG.INVENTORY.CAJA_DIARIA_TAB || 'CAJA_DIARIA';

    let movSheet = doc.sheetsByTitle[movTabName];
    if (!movSheet) {
        await doc.loadInfo();
        movSheet = doc.sheetsByTitle[movTabName];
        if (!movSheet) {
            movSheet = await doc.addSheet({
                title: movTabName,
                headerValues: CAJA_MOVIMIENTOS_HEADERS,
            });
        }
    }

    let daySheet = doc.sheetsByTitle[dayTabName];
    if (!daySheet) {
        await doc.loadInfo();
        daySheet = doc.sheetsByTitle[dayTabName];
        if (!daySheet) {
            daySheet = await doc.addSheet({
                title: dayTabName,
                headerValues: CAJA_DIARIA_HEADERS,
            });
        }
    }

    return { movSheet, daySheet };
}

async function assertDayIsOpen(daySheet: GoogleSpreadsheetWorksheet, date: string): Promise<void> {
    if (!date) return;
    const rows = await daySheet.getRows();
    const row = rows.find(r => String(r.get('Fecha') || '').trim() === date);
    if (row && String(row.get('Estado') || '').toUpperCase().trim() === 'CERRADA') {
        throw new Error('La caja de este día está cerrada. Reabre la caja primero para agregar o modificar movimientos.');
    }
}

/**
 * Loads all raw movements and day records from Google Sheets and computes
 * deterministic daily carryover balances across the full timeline.
 */
export async function loadCajaLedger(targetDate?: string): Promise<{
    selectedDay: CajaDaySummary;
    weekSummary: CajaWeekSummary;
    recentDays: CajaDaySummary[];
}> {
    const queryDate = targetDate && /^\d{4}-\d{2}-\d{2}$/.test(targetDate)
        ? targetDate
        : getMexicoDateString();

    const { movSheet, daySheet } = await getOrCreateCajaSheets();
    const [movRows, dayRows] = await Promise.all([
        movSheet.getRows(),
        daySheet.getRows(),
    ]);

    const movementsByDate: Record<string, CajaMovement[]> = {};
    for (const r of movRows) {
        const id = String(r.get('ID') || '').trim();
        const date = String(r.get('Fecha') || '').trim();
        if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;

        const rawType = String(r.get('Tipo') || 'COBRO').toUpperCase().trim();
        const type: CajaMovementType = rawType === 'GASTO' ? 'GASTO' : 'COBRO';
        const mov: CajaMovement = {
            id,
            date,
            time: String(r.get('Hora') || '').trim(),
            timestamp: String(r.get('Timestamp') || '').trim(),
            type,
            category: String(r.get('Categoria') || (type === 'COBRO' ? 'Servicio / Mano de Obra' : 'Otro Gasto')).trim(),
            concept: String(r.get('Concepto') || '').trim(),
            amount: Math.abs(parseAmount(r.get('Monto'))),
            vehiclePlate: String(r.get('Placa_Vehiculo') || '').trim() || undefined,
            vehicleInfo: String(r.get('Info_Vehiculo') || '').trim() || undefined,
            photoUrl: String(r.get('Foto_URL') || '').trim() || undefined,
            registeredBy: String(r.get('Registrado_Por') || '').trim() || undefined,
            editNotes: String(r.get('Notas_Edicion') || '').trim() || undefined,
        };

        if (!movementsByDate[date]) movementsByDate[date] = [];
        movementsByDate[date].push(mov);
    }

    // Sort movements within each date newest first for UI display (or chronological by timestamp)
    for (const d of Object.keys(movementsByDate)) {
        movementsByDate[d].sort((a, b) => {
            const ta = a.timestamp || `${a.date}T${a.time || '00:00'}:00`;
            const tb = b.timestamp || `${b.date}T${b.time || '00:00'}:00`;
            return tb.localeCompare(ta);
        });
    }

    const dayRecordsByDate: Record<string, RawDayRecord> = {};
    for (const r of dayRows) {
        const date = String(r.get('Fecha') || '').trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;

        let adjustmentHistory: CajaAdjustmentEntry[] = [];
        try {
            const rawHist = String(r.get('Historial_Ajustes_JSON') || '').trim();
            if (rawHist.startsWith('[')) {
                adjustmentHistory = JSON.parse(rawHist);
            }
        } catch {}

        const rawStatus = String(r.get('Estado') || 'ABIERTA').toUpperCase().trim();
        dayRecordsByDate[date] = {
            date,
            autoInitialSaved: parseOptionalNumber(r.get('Caja_Inicial_Auto')),
            manualInitial: parseOptionalNumber(r.get('Caja_Inicial_Manual')),
            adjustmentReason: String(r.get('Motivo_Ajuste') || '').trim(),
            adjustedBy: String(r.get('Ajustado_Por') || '').trim(),
            adjustedAt: String(r.get('Fecha_Ajuste') || '').trim(),
            status: rawStatus === 'CERRADA' ? 'CERRADA' : 'ABIERTA',
            closingNotes: String(r.get('Notas_Corte') || '').trim(),
            closedBy: String(r.get('Cerrado_Por') || '').trim(),
            closedAt: String(r.get('Hora_Cierre') || '').trim(),
            adjustmentHistory,
        };
    }

    // Active dates are all dates that actually have recorded movements or a daily record
    const activeDatesSet = new Set<string>([
        ...Object.keys(movementsByDate),
        ...Object.keys(dayRecordsByDate),
    ]);
    const sortedActiveDates = Array.from(activeDatesSet).sort();

    const computedActiveSummaries: Record<string, CajaDaySummary> = {};
    let prevActiveDate: string | null = null;

    for (const d of sortedActiveDates) {
        const autoInitial = prevActiveDate ? computedActiveSummaries[prevActiveDate].closingBalance : 0;
        const carryoverFromDate = prevActiveDate;
        const rec = dayRecordsByDate[d];
        const movs = movementsByDate[d] || [];

        const manualInitial = rec ? rec.manualInitial : null;
        const effectiveInitial = manualInitial !== null ? manualInitial : autoInitial;
        const adjustmentDelta = round2(effectiveInitial - autoInitial);

        const totalCobros = round2(
            movs.filter(m => m.type === 'COBRO').reduce((acc, m) => acc + m.amount, 0)
        );
        const totalGastos = round2(
            movs.filter(m => m.type === 'GASTO').reduce((acc, m) => acc + m.amount, 0)
        );
        const closingBalance = round2(effectiveInitial + totalCobros - totalGastos);

        computedActiveSummaries[d] = {
            date: d,
            autoInitial,
            carryoverFromDate,
            manualInitial,
            effectiveInitial,
            isAdjusted: manualInitial !== null,
            adjustmentDelta,
            adjustmentReason: rec?.adjustmentReason || '',
            adjustedBy: rec?.adjustedBy || '',
            adjustedAt: rec?.adjustedAt || '',
            adjustmentHistory: rec?.adjustmentHistory || [],
            totalCobros,
            totalGastos,
            closingBalance,
            movementsCount: movs.length,
            status: rec?.status || 'ABIERTA',
            closingNotes: rec?.closingNotes || '',
            closedBy: rec?.closedBy || '',
            closedAt: rec?.closedAt || '',
            movements: movs,
        };

        prevActiveDate = d;
    }

    // Helper to synthesize summary for ANY date (even if not yet in activeDates)
    const getSummaryForDate = (d: string): CajaDaySummary => {
        if (computedActiveSummaries[d]) {
            return computedActiveSummaries[d];
        }
        // Find latest active date strictly before d
        let priorDate: string | null = null;
        for (let i = sortedActiveDates.length - 1; i >= 0; i--) {
            if (sortedActiveDates[i] < d) {
                priorDate = sortedActiveDates[i];
                break;
            }
        }
        const autoInitial = priorDate ? computedActiveSummaries[priorDate].closingBalance : 0;
        return {
            date: d,
            autoInitial,
            carryoverFromDate: priorDate,
            manualInitial: null,
            effectiveInitial: autoInitial,
            isAdjusted: false,
            adjustmentDelta: 0,
            adjustmentReason: '',
            adjustedBy: '',
            adjustedAt: '',
            adjustmentHistory: [],
            totalCobros: 0,
            totalGastos: 0,
            closingBalance: autoInitial,
            movementsCount: 0,
            status: 'ABIERTA',
            closingNotes: '',
            closedBy: '',
            closedAt: '',
            movements: [],
        };
    };

    const selectedDay = getSummaryForDate(queryDate);

    // Build Weekly Summary (Monday..Sunday containing queryDate)
    const { weekStart, weekEnd, days: weekDayDates } = getWeekRangeForDate(queryDate);
    const weekDays = weekDayDates.map(d => getSummaryForDate(d));

    // Find opening balance of the week (Monday's autoInitial before adjustments, or Monday's effectiveInitial?
    // Let's keep accounting 100% transparent:
    // Monday starts with weekDays[0].autoInitial if carried over from prior week; if Monday itself was the very first day ever (carryoverFromDate === null), openingBalance is Monday's effectiveInitial and Monday isn't counted as an "intra-week adjustment"!)
    const firstActiveInWeekIdx = weekDays.findIndex(
        day => day.movementsCount > 0 || day.isAdjusted || dayRecordsByDate[day.date] !== undefined
    );

    let openingBalance = weekDays[0].autoInitial;
    let openingCarryoverFrom = weekDays[0].carryoverFromDate;
    let netIntraWeekAdjustments = 0;
    const adjustments: CajaWeekSummary['adjustments'] = [];

    weekDays.forEach((day, idx) => {
        if (!day.isAdjusted) return;

        // If there was no prior history before this day (very first apertura of caja ever), treat its manualInitial as the week's opening balance!
        if (day.carryoverFromDate === null && idx === firstActiveInWeekIdx) {
            openingBalance = day.effectiveInitial;
            openingCarryoverFrom = null;
            adjustments.push({
                date: day.date,
                previousAmount: 0,
                newAmount: day.effectiveInitial,
                delta: 0,
                reason: day.adjustmentReason || 'Apertura inicial de caja',
                adjustedBy: day.adjustedBy,
            });
        } else {
            netIntraWeekAdjustments = round2(netIntraWeekAdjustments + day.adjustmentDelta);
            adjustments.push({
                date: day.date,
                previousAmount: day.autoInitial,
                newAmount: day.effectiveInitial,
                delta: day.adjustmentDelta,
                reason: day.adjustmentReason,
                adjustedBy: day.adjustedBy,
            });
        }
    });

    const weekTotalCobros = round2(weekDays.reduce((acc, d) => acc + d.totalCobros, 0));
    const weekTotalGastos = round2(weekDays.reduce((acc, d) => acc + d.totalGastos, 0));
    const weekClosingBalance = round2(
        openingBalance + weekTotalCobros - weekTotalGastos + netIntraWeekAdjustments
    );

    // Group categories across the week
    const cobrosCatMap: Record<string, { amount: number; count: number }> = {};
    const gastosCatMap: Record<string, { amount: number; count: number }> = {};
    for (const day of weekDays) {
        for (const m of day.movements) {
            const targetMap = m.type === 'COBRO' ? cobrosCatMap : gastosCatMap;
            const cat = m.category || (m.type === 'COBRO' ? 'Otro Ingreso' : 'Otro Gasto');
            if (!targetMap[cat]) targetMap[cat] = { amount: 0, count: 0 };
            targetMap[cat].amount = round2(targetMap[cat].amount + m.amount);
            targetMap[cat].count += 1;
        }
    }

    const cobrosByCategory = Object.entries(cobrosCatMap)
        .map(([category, v]) => ({ category, amount: v.amount, count: v.count }))
        .sort((a, b) => b.amount - a.amount);

    const gastosByCategory = Object.entries(gastosCatMap)
        .map(([category, v]) => ({ category, amount: v.amount, count: v.count }))
        .sort((a, b) => b.amount - a.amount);

    const weekSummary: CajaWeekSummary = {
        weekStart,
        weekEnd,
        openingBalance,
        openingCarryoverFrom,
        totalCobros: weekTotalCobros,
        totalGastos: weekTotalGastos,
        netIntraWeekAdjustments,
        closingBalance: weekClosingBalance,
        days: weekDays,
        cobrosByCategory,
        gastosByCategory,
        adjustments,
    };

    // Last 10 active days (most recent first) for quick navigation history
    const recentDays = sortedActiveDates
        .slice(-10)
        .reverse()
        .map(d => computedActiveSummaries[d]);

    return {
        selectedDay,
        weekSummary,
        recentDays,
    };
}

/**
 * Adds a new Cobro or Gasto movement.
 */
export async function addCajaMovement(input: {
    date?: string;
    type: CajaMovementType;
    category: string;
    concept: string;
    amount: number;
    vehiclePlate?: string;
    vehicleInfo?: string;
    photoUrl?: string;
    registeredBy?: string;
}): Promise<CajaMovement> {
    const { movSheet, daySheet } = await getOrCreateCajaSheets();
    const now = new Date();
    const date = input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date)
        ? input.date
        : getMexicoDateString(now);

    await assertDayIsOpen(daySheet, date);
    const time = getMexicoTimeString(now);
    const timestamp = now.toISOString();
    const id = `mov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const cleanAmount = round2(Math.abs(input.amount));

    const movement: CajaMovement = {
        id,
        date,
        time,
        timestamp,
        type: input.type === 'GASTO' ? 'GASTO' : 'COBRO',
        category: input.category.trim() || (input.type === 'GASTO' ? 'Otro Gasto' : 'Servicio / Mano de Obra'),
        concept: input.concept.trim(),
        amount: cleanAmount,
        vehiclePlate: input.vehiclePlate?.trim().toUpperCase() || undefined,
        vehicleInfo: input.vehicleInfo?.trim() || undefined,
        photoUrl: input.photoUrl?.trim() || undefined,
        registeredBy: input.registeredBy?.trim() || undefined,
    };

    await movSheet.addRow({
        ID: movement.id,
        Fecha: movement.date,
        Hora: movement.time,
        Timestamp: movement.timestamp,
        Tipo: movement.type,
        Categoria: movement.category,
        Concepto: movement.concept,
        Monto: movement.amount,
        Placa_Vehiculo: movement.vehiclePlate || '',
        Info_Vehiculo: movement.vehicleInfo || '',
        Foto_URL: movement.photoUrl || '',
        Registrado_Por: movement.registeredBy || '',
        Notas_Edicion: '',
    });

    return movement;
}

/**
 * Updates an existing movement by ID.
 */
export async function updateCajaMovement(input: {
    id: string;
    type?: CajaMovementType;
    category?: string;
    concept?: string;
    amount?: number;
    vehiclePlate?: string;
    vehicleInfo?: string;
    photoUrl?: string;
    registeredBy?: string;
    editReason?: string;
}): Promise<{ success: boolean }> {
    const { movSheet, daySheet } = await getOrCreateCajaSheets();
    const rows = await movSheet.getRows();
    const targetRow = rows.find(r => String(r.get('ID') || '').trim() === input.id);
    if (!targetRow) {
        throw new Error('No se encontró el movimiento especificado.');
    }

    const rowDate = String(targetRow.get('Fecha') || '').trim();
    await assertDayIsOpen(daySheet, rowDate);

    const prevAmount = parseAmount(targetRow.get('Monto'));
    if (input.type) targetRow.set('Tipo', input.type === 'GASTO' ? 'GASTO' : 'COBRO');
    if (input.category !== undefined) targetRow.set('Categoria', input.category.trim());
    if (input.concept !== undefined) targetRow.set('Concepto', input.concept.trim());
    if (input.amount !== undefined) targetRow.set('Monto', round2(Math.abs(input.amount)));
    if (input.vehiclePlate !== undefined) targetRow.set('Placa_Vehiculo', input.vehiclePlate.trim().toUpperCase());
    if (input.vehicleInfo !== undefined) targetRow.set('Info_Vehiculo', input.vehicleInfo.trim());
    if (input.photoUrl !== undefined) targetRow.set('Foto_URL', input.photoUrl.trim());
    if (input.registeredBy !== undefined && input.registeredBy.trim()) {
        targetRow.set('Registrado_Por', input.registeredBy.trim());
    }

    const noteParts: string[] = [];
    const existingNote = String(targetRow.get('Notas_Edicion') || '').trim();
    if (existingNote) noteParts.push(existingNote);
    if (input.editReason?.trim()) {
        const timeStr = getMexicoTimeString();
        const amountChanged = input.amount !== undefined && Math.abs(round2(input.amount) - prevAmount) >= 0.01;
        const deltaInfo = amountChanged ? ` (antes $${prevAmount.toFixed(2)})` : '';
        noteParts.push(`[${timeStr}] ${input.editReason.trim()}${deltaInfo}`);
    }
    if (noteParts.length > 0) {
        targetRow.set('Notas_Edicion', noteParts.join(' | '));
    }

    await targetRow.save();
    return { success: true };
}

/**
 * Deletes a movement by ID.
 */
export async function deleteCajaMovement(id: string): Promise<{ success: boolean }> {
    const { movSheet, daySheet } = await getOrCreateCajaSheets();
    const rows = await movSheet.getRows();
    const targetRow = rows.find(r => String(r.get('ID') || '').trim() === id);
    if (!targetRow) {
        throw new Error('No se encontró el movimiento para eliminar.');
    }
    const rowDate = String(targetRow.get('Fecha') || '').trim();
    await assertDayIsOpen(daySheet, rowDate);
    await targetRow.delete();
    return { success: true };
}

/**
 * Sets or adjusts the Initial Cash (Caja Inicial) for a date, requiring a reason.
 * Passing resetToAuto=true clears manual override back to automatic carryover (also logging reason).
 */
export async function updateCajaInitialBalance(input: {
    date: string;
    newAmount?: number;
    resetToAuto?: boolean;
    reason: string;
    adjustedBy?: string;
}): Promise<{ success: boolean }> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
        throw new Error('Fecha inválida.');
    }
    const cleanReason = (input.reason || '').trim();
    if (!cleanReason) {
        throw new Error('Debes indicar la razón o motivo para editar la caja inicial.');
    }

    // Load current ledger first so we record the exact previous effectiveInitial and autoInitial
    const { selectedDay } = await loadCajaLedger(input.date);
    if (selectedDay.status === 'CERRADA') {
        throw new Error('La caja de este día está cerrada. Reabre la caja primero para editar la caja inicial.');
    }
    const { daySheet } = await getOrCreateCajaSheets();
    const rows = await daySheet.getRows();
    const existingRow = rows.find(r => String(r.get('Fecha') || '').trim() === input.date);

    const nowIso = new Date().toISOString();
    const author = (input.adjustedBy || '').trim() || 'Encargado';
    const nextManual = input.resetToAuto ? null : round2(Math.max(0, Number(input.newAmount) || 0));
    const nextEffective = nextManual !== null ? nextManual : selectedDay.autoInitial;

    const historyEntry: CajaAdjustmentEntry = {
        previousAmount: selectedDay.effectiveInitial,
        newAmount: nextEffective,
        reason: cleanReason,
        adjustedBy: author,
        timestamp: nowIso,
    };

    const updatedHistory = [...(selectedDay.adjustmentHistory || []), historyEntry];

    if (existingRow) {
        existingRow.set('Caja_Inicial_Auto', selectedDay.autoInitial);
        existingRow.set('Caja_Inicial_Manual', nextManual !== null ? nextManual : '');
        existingRow.set('Motivo_Ajuste', input.resetToAuto ? '' : cleanReason);
        existingRow.set('Ajustado_Por', author);
        existingRow.set('Fecha_Ajuste', nowIso);
        existingRow.set('Historial_Ajustes_JSON', JSON.stringify(updatedHistory));
        await existingRow.save();
    } else {
        await daySheet.addRow({
            Fecha: input.date,
            Caja_Inicial_Auto: selectedDay.autoInitial,
            Caja_Inicial_Manual: nextManual !== null ? nextManual : '',
            Motivo_Ajuste: input.resetToAuto ? '' : cleanReason,
            Ajustado_Por: author,
            Fecha_Ajuste: nowIso,
            Estado: 'ABIERTA',
            Notas_Corte: '',
            Cerrado_Por: '',
            Hora_Cierre: '',
            Historial_Ajustes_JSON: JSON.stringify(updatedHistory),
        });
    }

    return { success: true };
}

/**
 * Marks a day as CERRADA (Corte realizado) or reopens it (ABIERTA).
 */
export async function updateCajaDayStatus(input: {
    date: string;
    status: CajaDayStatus;
    closingNotes?: string;
    closedBy?: string;
}): Promise<{ success: boolean }> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
        throw new Error('Fecha inválida.');
    }

    const { selectedDay } = await loadCajaLedger(input.date);
    const { daySheet } = await getOrCreateCajaSheets();
    const rows = await daySheet.getRows();
    const existingRow = rows.find(r => String(r.get('Fecha') || '').trim() === input.date);
    const nowIso = new Date().toISOString();

    if (existingRow) {
        existingRow.set('Estado', input.status);
        if (input.closingNotes !== undefined) {
            existingRow.set('Notas_Corte', input.closingNotes.trim());
        }
        if (input.status === 'CERRADA') {
            existingRow.set('Cerrado_Por', (input.closedBy || '').trim() || 'Encargado');
            existingRow.set('Hora_Cierre', nowIso);
        }
        await existingRow.save();
    } else {
        await daySheet.addRow({
            Fecha: input.date,
            Caja_Inicial_Auto: selectedDay.autoInitial,
            Caja_Inicial_Manual: selectedDay.manualInitial !== null ? selectedDay.manualInitial : '',
            Motivo_Ajuste: selectedDay.adjustmentReason || '',
            Ajustado_Por: selectedDay.adjustedBy || '',
            Fecha_Ajuste: selectedDay.adjustedAt || '',
            Estado: input.status,
            Notas_Corte: (input.closingNotes || '').trim(),
            Cerrado_Por: input.status === 'CERRADA' ? ((input.closedBy || '').trim() || 'Encargado') : '',
            Hora_Cierre: input.status === 'CERRADA' ? nowIso : '',
            Historial_Ajustes_JSON: JSON.stringify(selectedDay.adjustmentHistory || []),
        });
    }

    return { success: true };
}
