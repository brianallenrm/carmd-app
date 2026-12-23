"use client";

import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
    X,
    Wallet,
    AlertTriangle,
    RotateCcw,
    Loader2,
    History,
    User,
} from "lucide-react";
import {
    CajaDaySummary,
    formatCurrencyOnBlur,
    formatLiveCurrencyInput,
    formatMXN,
    formatSpanishDateShort,
    numberToCurrencyInput,
    parseCurrencyInput,
} from "@/types/caja";

interface AdjustInitialModalProps {
    isOpen: boolean;
    day: CajaDaySummary;
    defaultAuthor: string;
    onClose: () => void;
    onSaved: (ledgerData: any, savedAuthor: string) => void;
}

const QUICK_REASONS = [
    "Se entregó efectivo a administración / depósito",
    "Se dejó fondo extra para cambio en caja",
    "Ajuste por conteo físico al iniciar el día",
    "Apertura inicial de caja",
];

export default function AdjustInitialModal({
    isOpen,
    day,
    defaultAuthor,
    onClose,
    onSaved,
}: AdjustInitialModalProps) {
    const [amountStr, setAmountStr] = useState("");
    const [reason, setReason] = useState("");
    const [adjustedBy, setAdjustedBy] = useState(defaultAuthor);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!isOpen) return;
        setAmountStr(numberToCurrencyInput(day.effectiveInitial));
        setReason("");
        setAdjustedBy(defaultAuthor);
        setError(null);
    }, [isOpen, day, defaultAuthor]);

    if (!isOpen) return null;

    const parsedAmount = parseCurrencyInput(amountStr);
    const validAmount = Number.isFinite(parsedAmount) && parsedAmount >= 0;
    const deltaVsAuto = validAmount ? parsedAmount - day.autoInitial : 0;

    const handleSave = async (resetToAuto: boolean = false) => {
        setError(null);
        if (!resetToAuto && !validAmount) {
            setError("Ingresa un monto válido para la caja inicial ($0 o mayor).");
            return;
        }
        if (!reason.trim() || reason.trim().length < 4) {
            setError("Por favor escribe la razón por la que se modifica la caja inicial.");
            return;
        }

        setIsSaving(true);
        try {
            const res = await fetch("/api/os/caja", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "adjust_initial",
                    date: day.date,
                    newAmount: resetToAuto ? undefined : parsedAmount,
                    resetToAuto,
                    reason: reason.trim(),
                    adjustedBy: adjustedBy.trim() || "Encargado",
                }),
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "No se pudo actualizar la caja inicial.");
            }

            onSaved(data, adjustedBy.trim());
            onClose();
        } catch (err: any) {
            setError(err?.message || "Error al guardar el ajuste.");
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <AnimatePresence>
            <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4">
                <motion.div
                    initial={{ opacity: 0, y: 20, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 12, scale: 0.97 }}
                    transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                    className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col overflow-hidden"
                >
                    {/* Header */}
                    <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-amber-50/50">
                        <div className="flex items-center gap-2.5">
                            <div className="p-2 rounded-xl bg-[#f16315] text-white shadow-sm">
                                <Wallet size={18} />
                            </div>
                            <div>
                                <h2 className="text-base font-black text-slate-900 leading-tight">
                                    Editar Caja Inicial
                                </h2>
                                <p className="text-[11px] text-slate-500 font-semibold">
                                    {formatSpanishDateShort(day.date)} • Requiere indicar el motivo
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                            <X size={20} />
                        </button>
                    </div>

                    <div className="p-5 space-y-4 overflow-y-auto">
                        {/* Carryover Reference Box */}
                        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                            <div>
                                <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                                    {day.carryoverFromDate
                                        ? `Corte del día anterior (${formatSpanishDateShort(day.carryoverFromDate)})`
                                        : "Sin corte previo registrado"}
                                </p>
                                <p className="text-lg font-black text-slate-800 mt-0.5 tabular-nums">
                                    {formatMXN(day.autoInitial)}
                                </p>
                            </div>
                            {day.isAdjusted && (
                                <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black uppercase">
                                    Actual: {formatMXN(day.effectiveInitial)}
                                </span>
                            )}
                        </div>

                        {/* New Amount Input */}
                        <div>
                            <label className="block text-[11px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                Efectivo Real en Caja Inicial *
                            </label>
                            <div className="flex items-center rounded-2xl border-2 border-slate-200 focus-within:border-[#f16315] bg-white px-4 py-3 transition-colors">
                                <span className="text-2xl font-black text-[#f16315] mr-1.5 select-none">$</span>
                                <input
                                    type="text"
                                    inputMode="decimal"
                                    placeholder="0.00"
                                    value={amountStr}
                                    onChange={(e) =>
                                        setAmountStr(formatLiveCurrencyInput(e.target.value))
                                    }
                                    onBlur={() =>
                                        setAmountStr((prev) => formatCurrencyOnBlur(prev))
                                    }
                                    onFocus={(e) => e.target.select()}
                                    className="w-full text-2xl font-black text-slate-900 focus:outline-none tabular-nums"
                                />
                            </div>
                            {day.carryoverFromDate && validAmount && Math.abs(deltaVsAuto) >= 0.01 && (
                                <p
                                    className={`text-xs font-bold mt-1.5 ${
                                        deltaVsAuto < 0 ? "text-amber-700" : "text-emerald-700"
                                    }`}
                                >
                                    Diferencia vs. corte anterior:{" "}
                                    {deltaVsAuto > 0 ? `+${formatMXN(deltaVsAuto)}` : formatMXN(deltaVsAuto)}
                                </p>
                            )}
                        </div>

                        {/* Mandatory Reason */}
                        <div>
                            <label className="block text-[11px] font-black text-slate-600 uppercase tracking-wider mb-1.5">
                                Razón / Motivo del ajuste *
                            </label>
                            <textarea
                                rows={2}
                                placeholder="Explica por qué cambió la caja inicial (ej. Se entregaron $2,000 a mis papás / fondo inicial)..."
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#f16315] focus:outline-none resize-none"
                            />
                            <div className="flex flex-wrap gap-1.5 mt-2">
                                {QUICK_REASONS.map((qr) => (
                                    <button
                                        key={qr}
                                        type="button"
                                        onClick={() => setReason(qr)}
                                        className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-orange-50 text-slate-600 hover:text-[#f16315] transition-colors cursor-pointer text-left"
                                    >
                                        {qr}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Author */}
                        <div>
                            <label className="block text-[11px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                Quién realiza el ajuste
                            </label>
                            <div className="relative">
                                <User
                                    size={14}
                                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                                />
                                <input
                                    type="text"
                                    placeholder="Nombre del encargado"
                                    value={adjustedBy}
                                    onChange={(e) => setAdjustedBy(e.target.value)}
                                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-xs font-bold text-slate-800 focus:bg-white focus:border-[#f16315] focus:outline-none"
                                />
                            </div>
                        </div>

                        {/* Previous adjustments history on this day */}
                        {day.adjustmentHistory && day.adjustmentHistory.length > 0 && (
                            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
                                <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider flex items-center gap-1">
                                    <History size={11} /> Historial de ajustes de este día
                                </p>
                                <div className="space-y-1 max-h-24 overflow-y-auto">
                                    {day.adjustmentHistory.map((h, i) => (
                                        <p key={i} className="text-[11px] text-slate-600 leading-snug">
                                            <strong>
                                                {formatMXN(h.previousAmount)} → {formatMXN(h.newAmount)}
                                            </strong>{" "}
                                            • {h.reason}{" "}
                                            <span className="text-slate-400">({h.adjustedBy})</span>
                                        </p>
                                    ))}
                                </div>
                            </div>
                        )}

                        {error && (
                            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2 text-xs font-bold text-rose-700">
                                <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                                <span>{error}</span>
                            </div>
                        )}

                        {/* Buttons */}
                        <div className="space-y-2 pt-1">
                            <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleSave(false)}
                                className="w-full py-3.5 rounded-2xl bg-[#f16315] hover:bg-[#e0580e] text-white text-sm font-black shadow-lg shadow-orange-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                            >
                                {isSaving ? (
                                    <>
                                        <Loader2 size={18} className="animate-spin" />
                                        Guardando ajuste...
                                    </>
                                ) : (
                                    "Guardar Caja Inicial"
                                )}
                            </button>

                            {day.isAdjusted && day.carryoverFromDate && (
                                <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() => handleSave(true)}
                                    className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                                >
                                    <RotateCcw size={13} />
                                    Restaurar corte automático ({formatMXN(day.autoInitial)})
                                </button>
                            )}
                        </div>
                    </div>
                </motion.div>
            </div>
        </AnimatePresence>
    );
}
