export type CajaMovementType = 'COBRO' | 'GASTO';

export type CajaDayStatus = 'ABIERTA' | 'CERRADA';

export interface CajaMovement {
    id: string;
    date: string; // YYYY-MM-DD (America/Mexico_City)
    time: string; // HH:mm
    timestamp: string; // ISO
    type: CajaMovementType;
    category: string;
    concept: string;
    amount: number;
    vehiclePlate?: string;
    vehicleInfo?: string;
    photoUrl?: string;
    registeredBy?: string;
    editNotes?: string;
}

export interface CajaAdjustmentEntry {
    previousAmount: number;
    newAmount: number;
    reason: string;
    adjustedBy: string;
    timestamp: string;
}

export interface CajaDaySummary {
    date: string; // YYYY-MM-DD
    autoInitial: number; // Closing balance carried over from previous active day
    carryoverFromDate: string | null; // YYYY-MM-DD of the previous day cut, if any
    manualInitial: number | null; // If overridden/set manually
    effectiveInitial: number; // manualInitial ?? autoInitial
    isAdjusted: boolean; // manualInitial !== null && (carryoverFromDate === null || Math.abs(manualInitial - autoInitial) >= 0.01 || Boolean(adjustmentReason))
    adjustmentDelta: number; // effectiveInitial - autoInitial (when carryoverFromDate !== null, or manualInitial if first day)
    adjustmentReason: string;
    adjustedBy: string;
    adjustedAt: string;
    adjustmentHistory: CajaAdjustmentEntry[];
    totalCobros: number;
    totalGastos: number;
    closingBalance: number;
    movementsCount: number;
    status: CajaDayStatus;
    closingNotes: string;
    closedBy: string;
    closedAt: string;
    movements: CajaMovement[];
}

export interface CajaWeekSummary {
    weekStart: string; // Monday YYYY-MM-DD
    weekEnd: string; // Sunday YYYY-MM-DD
    openingBalance: number; // Effective initial balance at start of week
    openingCarryoverFrom: string | null;
    totalCobros: number;
    totalGastos: number;
    netIntraWeekAdjustments: number; // Sum of manual initial cash deltas on days after the first active day (or adjustments relative to carryover)
    closingBalance: number; // Final cash in box at end of week
    days: CajaDaySummary[];
    cobrosByCategory: Array<{ category: string; amount: number; count: number }>;
    gastosByCategory: Array<{ category: string; amount: number; count: number }>;
    adjustments: Array<{
        date: string;
        previousAmount: number;
        newAmount: number;
        delta: number;
        reason: string;
        adjustedBy: string;
    }>;
}

export const COBRO_CATEGORIES = [
    'Servicio / Mano de Obra',
    'Anticipo de Trabajo',
    'Diagnóstico / Revisión',
    'Liquidación de Nota',
    'Venta de Refacción',
    'Otro Ingreso',
] as const;

export const GASTO_CATEGORIES = [
    'Refacciones / Piezas',
    'Torno / Servicio Externo',
    'Insumos de Taller / Limpieza',
    'Servicios (Luz, Internet, Agua)',
    'Gasolina / Viáticos',
    'Comida / Personal',
    'Papelería / Extras',
    'Retiro / Depósito Administración',
    'Otro Gasto',
] as const;

/**
 * Returns YYYY-MM-DD in America/Mexico_City timezone.
 */
export function getMexicoDateString(date: Date = new Date()): string {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Mexico_City',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(date);

    const y = parts.find(p => p.type === 'year')?.value || '2026';
    const m = parts.find(p => p.type === 'month')?.value || '01';
    const d = parts.find(p => p.type === 'day')?.value || '01';
    return `${y}-${m}-${d}`;
}

/**
 * Returns HH:mm (24h) in America/Mexico_City timezone.
 */
export function getMexicoTimeString(date: Date = new Date()): string {
    return new Intl.DateTimeFormat('es-MX', {
        timeZone: 'America/Mexico_City',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(date);
}

/**
 * Parses YYYY-MM-DD safely into UTC noon Date so weekday/date math never shifts by TZ.
 */
export function parseYMDToNoonUTC(ymd: string): Date {
    const [y, m, d] = ymd.split('-').map(Number);
    return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0));
}

export function formatDateToYMDUTC(d: Date): string {
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

export function shiftYMD(ymd: string, deltaDays: number): string {
    const dt = parseYMDToNoonUTC(ymd);
    dt.setUTCDate(dt.getUTCDate() + deltaDays);
    return formatDateToYMDUTC(dt);
}

/**
 * Given any YYYY-MM-DD, returns the Monday..Sunday week range containing it.
 */
export function getWeekRangeForDate(ymd: string): { weekStart: string; weekEnd: string; days: string[] } {
    const dt = parseYMDToNoonUTC(ymd);
    const utcDay = dt.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
    const diffToMonday = utcDay === 0 ? -6 : 1 - utcDay;
    const monday = new Date(dt);
    monday.setUTCDate(dt.getUTCDate() + diffToMonday);

    const days: string[] = [];
    for (let i = 0; i < 7; i++) {
        const cur = new Date(monday);
        cur.setUTCDate(monday.getUTCDate() + i);
        days.push(formatDateToYMDUTC(cur));
    }

    return {
        weekStart: days[0],
        weekEnd: days[6],
        days,
    };
}

/**
 * Formats currency in MXN ($1,234.50 or $1,234 if whole/clean, always 2 decimals for clarity).
 */
export function formatMXN(amount: number): string {
    const safe = Number.isFinite(amount) ? amount : 0;
    const absFormatted = Math.abs(safe).toLocaleString('es-MX', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
    return safe < 0 ? `-$${absFormatted}` : `$${absFormatted}`;
}

/**
 * Formats a numeric input string live while the user types (e.g. "1000" -> "1,000", "1000.5" -> "1,000.5").
 */
export function formatLiveCurrencyInput(raw: string): string {
    if (!raw) return '';
    // Keep only digits and dots
    const cleaned = raw.replace(/[^0-9.]/g, '');
    if (!cleaned) return '';

    const dotIndex = cleaned.indexOf('.');
    const hasDot = dotIndex !== -1;

    let intPart = hasDot ? cleaned.slice(0, dotIndex) : cleaned;
    const decPart = hasDot
        ? cleaned
              .slice(dotIndex + 1)
              .replace(/\./g, '')
              .slice(0, 2)
        : '';

    // Strip leading zeros (keep single '0' if user typed '0' or '.5')
    intPart = intPart.replace(/^0+(?=\d)/, '');
    if (!intPart && hasDot) {
        intPart = '0';
    }

    const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return hasDot ? `${formattedInt}.${decPart}` : formattedInt;
}

/**
 * Formats a currency input string to full 2-decimal format on blur (e.g. "1,000" -> "1,000.00").
 */
export function formatCurrencyOnBlur(raw: string): string {
    const num = parseCurrencyInput(raw);
    if (!raw.trim() || !Number.isFinite(num)) return '';
    return num.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
}

/**
 * Formats a number into "1,000.00" (without '$' sign) for initializing currency inputs.
 */
export function numberToCurrencyInput(amount: number): string {
    if (!Number.isFinite(amount)) return '';
    return amount.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
}

/**
 * Parses a formatted currency input string ("1,000.00") back to a float.
 */
export function parseCurrencyInput(raw: string): number {
    if (!raw) return NaN;
    const cleaned = raw.replace(/[^0-9.]/g, '');
    if (!cleaned) return NaN;
    return parseFloat(cleaned);
}

/**
 * Formats YYYY-MM-DD into friendly Spanish label like "Miércoles 23 de dic, 2026"
 */
export function formatSpanishDateLong(ymd: string): string {
    if (!ymd) return '';
    const dt = parseYMDToNoonUTC(ymd);
    const formatted = new Intl.DateTimeFormat('es-MX', {
        timeZone: 'UTC',
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    }).format(dt);
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

/**
 * Formats YYYY-MM-DD into compact Spanish label like "Mié 23 dic"
 */
export function formatSpanishDateShort(ymd: string): string {
    if (!ymd) return '';
    const dt = parseYMDToNoonUTC(ymd);
    const formatted = new Intl.DateTimeFormat('es-MX', {
        timeZone: 'UTC',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    }).format(dt);
    return formatted.replace(/\./g, '').replace(/^\w/, c => c.toUpperCase());
}
