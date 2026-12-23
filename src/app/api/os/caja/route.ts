import { NextRequest, NextResponse } from 'next/server';
import {
    addCajaMovement,
    deleteCajaMovement,
    loadCajaLedger,
    updateCajaDayStatus,
    updateCajaInitialBalance,
    updateCajaMovement,
} from '@/lib/caja-sheets';

export const dynamic = 'force-dynamic';

/**
 * GET /api/os/caja?date=YYYY-MM-DD
 * Returns the day summary (with automatic carryover from previous day),
 * weekly summary (Mon-Sun), and recent active days.
 */
export async function GET(request: NextRequest) {
    try {
        const { searchParams } = new URL(request.url);
        const date = searchParams.get('date') || undefined;
        const ledger = await loadCajaLedger(date);
        return NextResponse.json(ledger);
    } catch (error: any) {
        console.error('[API /os/caja GET Error]', error);
        return NextResponse.json(
            { error: error?.message || 'Error al cargar el control de caja' },
            { status: 500 }
        );
    }
}

/**
 * POST /api/os/caja
 * Creates a new Cobro or Gasto movement and returns updated ledger.
 */
export async function POST(request: NextRequest) {
    try {
        const body = await request.json();
        const {
            date,
            type,
            category,
            concept,
            amount,
            vehiclePlate,
            vehicleInfo,
            photoUrl,
            registeredBy,
        } = body;

        const numericAmount = Number(amount);
        if (!concept || !String(concept).trim()) {
            return NextResponse.json({ error: 'Ingresa el concepto del movimiento.' }, { status: 400 });
        }
        if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
            return NextResponse.json({ error: 'Ingresa un monto válido mayor a $0.' }, { status: 400 });
        }

        const movement = await addCajaMovement({
            date,
            type: type === 'GASTO' ? 'GASTO' : 'COBRO',
            category: category || '',
            concept: String(concept),
            amount: numericAmount,
            vehiclePlate,
            vehicleInfo,
            photoUrl,
            registeredBy,
        });

        const ledger = await loadCajaLedger(movement.date);
        return NextResponse.json({ success: true, movement, ...ledger });
    } catch (error: any) {
        console.error('[API /os/caja POST Error]', error);
        return NextResponse.json(
            { error: error?.message || 'Error al guardar el movimiento' },
            { status: 500 }
        );
    }
}

/**
 * PUT /api/os/caja
 * Updates an existing movement by id and returns updated ledger.
 */
export async function PUT(request: NextRequest) {
    try {
        const body = await request.json();
        const {
            id,
            date,
            type,
            category,
            concept,
            amount,
            vehiclePlate,
            vehicleInfo,
            photoUrl,
            registeredBy,
            editReason,
        } = body;

        if (!id) {
            return NextResponse.json({ error: 'Falta el ID del movimiento.' }, { status: 400 });
        }
        if (amount !== undefined && (!Number.isFinite(Number(amount)) || Number(amount) <= 0)) {
            return NextResponse.json({ error: 'Ingresa un monto válido mayor a $0.' }, { status: 400 });
        }

        await updateCajaMovement({
            id,
            type,
            category,
            concept,
            amount: amount !== undefined ? Number(amount) : undefined,
            vehiclePlate,
            vehicleInfo,
            photoUrl,
            registeredBy,
            editReason,
        });

        const ledger = await loadCajaLedger(date);
        return NextResponse.json({ success: true, ...ledger });
    } catch (error: any) {
        console.error('[API /os/caja PUT Error]', error);
        return NextResponse.json(
            { error: error?.message || 'Error al actualizar el movimiento' },
            { status: 500 }
        );
    }
}

/**
 * PATCH /api/os/caja
 * Handles two day-level actions:
 * 1) action === 'adjust_initial': Edit Caja Inicial (requires reason)
 * 2) action === 'set_status': Close or reopen day cut (CERRADA | ABIERTA)
 */
export async function PATCH(request: NextRequest) {
    try {
        const body = await request.json();
        const { action, date } = body;

        if (!date) {
            return NextResponse.json({ error: 'Falta la fecha del corte.' }, { status: 400 });
        }

        if (action === 'adjust_initial') {
            const { newAmount, resetToAuto, reason, adjustedBy } = body;
            if (!reason || !String(reason).trim()) {
                return NextResponse.json(
                    { error: 'Por favor escribe la razón por la que se modifica la caja inicial.' },
                    { status: 400 }
                );
            }
            if (!resetToAuto && (!Number.isFinite(Number(newAmount)) || Number(newAmount) < 0)) {
                return NextResponse.json(
                    { error: 'Ingresa un monto válido para la caja inicial.' },
                    { status: 400 }
                );
            }

            await updateCajaInitialBalance({
                date,
                newAmount: resetToAuto ? undefined : Number(newAmount),
                resetToAuto: Boolean(resetToAuto),
                reason: String(reason),
                adjustedBy,
            });
        } else if (action === 'set_status') {
            const { status, closingNotes, closedBy } = body;
            await updateCajaDayStatus({
                date,
                status: status === 'CERRADA' ? 'CERRADA' : 'ABIERTA',
                closingNotes,
                closedBy,
            });
        } else {
            return NextResponse.json({ error: 'Acción no reconocida.' }, { status: 400 });
        }

        const ledger = await loadCajaLedger(date);
        return NextResponse.json({ success: true, ...ledger });
    } catch (error: any) {
        console.error('[API /os/caja PATCH Error]', error);
        return NextResponse.json(
            { error: error?.message || 'Error al actualizar la caja del día' },
            { status: 500 }
        );
    }
}

/**
 * DELETE /api/os/caja?id=mov_...&date=YYYY-MM-DD
 * Deletes a movement and returns updated ledger.
 */
export async function DELETE(request: NextRequest) {
    try {
        const { searchParams } = new URL(request.url);
        const id = searchParams.get('id');
        const date = searchParams.get('date') || undefined;

        if (!id) {
            return NextResponse.json({ error: 'Falta el ID del movimiento.' }, { status: 400 });
        }

        await deleteCajaMovement(id);
        const ledger = await loadCajaLedger(date);
        return NextResponse.json({ success: true, ...ledger });
    } catch (error: any) {
        console.error('[API /os/caja DELETE Error]', error);
        return NextResponse.json(
            { error: error?.message || 'Error al eliminar el movimiento' },
            { status: 500 }
        );
    }
}
