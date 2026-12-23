"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
    ArrowDownLeft,
    ArrowUpRight,
    Calendar,
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    Pencil,
    Trash2,
    Car,
    Camera,
    Share2,
    MessageCircle,
    RefreshCw,
    Search,
    CheckCircle2,
    Lock,
    Unlock,
    AlertTriangle,
    Calculator,
    X,
    ExternalLink,
    Loader2,
    User,
    Receipt,
} from "lucide-react";
import {
    CajaDaySummary,
    CajaMovement,
    CajaMovementType,
    CajaWeekSummary,
    formatCurrencyOnBlur,
    formatLiveCurrencyInput,
    formatMXN,
    formatSpanishDateLong,
    formatSpanishDateShort,
    getMexicoDateString,
    parseCurrencyInput,
    shiftYMD,
} from "@/types/caja";
import { cleanVehicleInfo } from "@/lib/caja-report-image";
import MovementModal, { FloorVehicleOption } from "./_components/MovementModal";
import AdjustInitialModal from "./_components/AdjustInitialModal";
import ShareReportModal from "./_components/ShareReportModal";

const DENOMINATIONS = [1000, 500, 200, 100, 50, 20] as const;
const EASE_OUT_EXPO = [0.23, 1, 0.32, 1] as const;

export default function ControlDeCajaPage() {
    const todayYMD = useMemo(() => getMexicoDateString(), []);
    const [selectedDate, setSelectedDate] = useState<string>(todayYMD);
    const [activeView, setActiveView] = useState<"daily" | "weekly">("daily");

    // Ledger data
    const [daySummary, setDaySummary] = useState<CajaDaySummary | null>(null);
    const [weekSummary, setWeekSummary] = useState<CajaWeekSummary | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
    const [loadError, setLoadError] = useState<string | null>(null);

    // Vehicles in piso / recent inventory for linking
    const [vehicles, setVehicles] = useState<FloorVehicleOption[]>([]);

    // Author persistence
    const [defaultAuthor, setDefaultAuthor] = useState<string>("");

    // Filters in daily view
    const [typeFilter, setTypeFilter] = useState<"ALL" | "COBRO" | "GASTO">("ALL");
    const [searchQuery, setSearchQuery] = useState<string>("");

    // Modals state
    const [movementModalOpen, setMovementModalOpen] = useState(false);
    const [movementInitialType, setMovementInitialType] = useState<CajaMovementType>("COBRO");
    const [editingMovement, setEditingMovement] = useState<CajaMovement | null>(null);
    const [adjustModalOpen, setAdjustModalOpen] = useState(false);
    const [shareModalOpen, setShareModalOpen] = useState(false);
    const [shareInitialMode, setShareInitialMode] = useState<"daily" | "weekly">("daily");

    // Delete confirmation
    const [deletingMovement, setDeletingMovement] = useState<CajaMovement | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    // Lightbox for receipt photo
    const [lightboxPhoto, setLightboxPhoto] = useState<{
        url: string;
        title: string;
        amount: number;
    } | null>(null);

    // Closing cut & optional quick bill counter ("Arqueo rápido")
    const [closingNotes, setClosingNotes] = useState<string>("");
    const [isUpdatingStatus, setIsUpdatingStatus] = useState<boolean>(false);
    const [showArqueoHelper, setShowArqueoHelper] = useState<boolean>(false);
    const [billCounts, setBillCounts] = useState<Record<number, string>>({});
    const [coinsAmount, setCoinsAmount] = useState<string>("");

    useEffect(() => {
        try {
            const saved =
                localStorage.getItem("carmd_caja_encargado") ||
                localStorage.getItem("lastAdvisorName") ||
                "";
            if (saved) setDefaultAuthor(saved);
        } catch {}
    }, []);

    const persistAuthor = (name: string) => {
        if (!name) return;
        setDefaultAuthor(name);
        try {
            localStorage.setItem("carmd_caja_encargado", name);
        } catch {}
    };

    const fetchLedger = useCallback(
        async (dateToLoad: string, silent: boolean = false) => {
            if (silent) setIsRefreshing(true);
            else setIsLoading(true);
            setLoadError(null);

            try {
                const res = await fetch(`/api/os/caja?date=${encodeURIComponent(dateToLoad)}`, {
                    cache: "no-store",
                });
                const data = await res.json();
                if (!res.ok) {
                    throw new Error(data.error || "No se pudo cargar la caja.");
                }
                setDaySummary(data.selectedDay);
                setWeekSummary(data.weekSummary);
                setClosingNotes(data.selectedDay?.closingNotes || "");
            } catch (err: any) {
                console.error("Error loading caja:", err);
                setLoadError(err?.message || "Error de conexión al cargar Control de Caja.");
            } finally {
                setIsLoading(false);
                setIsRefreshing(false);
            }
        },
        []
    );

    const fetchFloorVehicles = useCallback(async () => {
        try {
            const res = await fetch("/api/os/recent-vehicles", { cache: "no-store" });
            if (!res.ok) return;
            const data = await res.json();
            if (!Array.isArray(data.vehicles)) return;

            const seenPlates = new Set<string>();
            const mapped: FloorVehicleOption[] = [];

            for (const v of data.vehicles) {
                const plate = String(v.vehicle?.plates || "").trim().toUpperCase();
                if (!plate || seenPlates.has(plate)) continue;
                seenPlates.add(plate);

                const isInactive =
                    v.status === "entregado" ||
                    v.status === "con_nota" ||
                    v.status === "salida_sin_nota" ||
                    v.floorData?.status === "ENTREGADO" ||
                    v.floorData?.status === "SALIDA_SIN_NOTA";

                mapped.push({
                    plates: plate,
                    brand: v.vehicle?.brand || "",
                    model: v.vehicle?.model || "",
                    year: String(v.vehicle?.year || "").replace(/\bmod\.\s*/gi, "").trim(),
                    clientName: v.client?.name || "",
                    status: v.status || "",
                    isActiveOnFloor: !isInactive,
                    motivo: v.motivo || "",
                });
            }

            setVehicles(mapped);
        } catch (err) {
            console.warn("Could not load recent vehicles for caja selector:", err);
        }
    }, []);

    useEffect(() => {
        fetchLedger(selectedDate);
    }, [selectedDate, fetchLedger]);

    useEffect(() => {
        fetchFloorVehicles();
    }, [fetchFloorVehicles]);

    const handleLedgerUpdated = (data: any, author?: string) => {
        if (data?.selectedDay) {
            setDaySummary(data.selectedDay);
            setClosingNotes(data.selectedDay.closingNotes || "");
        }
        if (data?.weekSummary) {
            setWeekSummary(data.weekSummary);
        }
        if (author) persistAuthor(author);
    };

    const isDayClosed = daySummary?.status === "CERRADA";

    const openNewMovement = (type: CajaMovementType) => {
        if (isDayClosed) return;
        setEditingMovement(null);
        setMovementInitialType(type);
        setMovementModalOpen(true);
    };

    const openEditMovement = (mov: CajaMovement) => {
        if (isDayClosed) return;
        setEditingMovement(mov);
        setMovementInitialType(mov.type);
        setMovementModalOpen(true);
    };

    const openShareModal = (mode: "daily" | "weekly") => {
        setShareInitialMode(mode);
        setShareModalOpen(true);
    };

    const handleDeleteConfirmed = async () => {
        if (!deletingMovement || isDayClosed) return;
        setIsDeleting(true);
        try {
            const res = await fetch(
                `/api/os/caja?id=${encodeURIComponent(deletingMovement.id)}&date=${encodeURIComponent(selectedDate)}`,
                { method: "DELETE" }
            );
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "No se pudo eliminar.");
            handleLedgerUpdated(data);
            setDeletingMovement(null);
        } catch (err: any) {
            alert(err?.message || "Error al eliminar el movimiento.");
        } finally {
            setIsDeleting(false);
        }
    };

    const handleToggleDayStatus = async (
        nextStatus: "ABIERTA" | "CERRADA",
        openShareAfter: boolean = false
    ) => {
        if (!daySummary) return;
        setIsUpdatingStatus(true);
        try {
            const res = await fetch("/api/os/caja", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "set_status",
                    date: daySummary.date,
                    status: nextStatus,
                    closingNotes,
                    closedBy: defaultAuthor || "Encargado",
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "No se pudo actualizar el estado del corte.");
            handleLedgerUpdated(data);
            if (openShareAfter) {
                openShareModal("daily");
            }
        } catch (err: any) {
            alert(err?.message || "Error al actualizar el corte.");
        } finally {
            setIsUpdatingStatus(false);
        }
    };

    // Filtered movements in Daily View
    const filteredMovements = useMemo(() => {
        if (!daySummary) return [];
        const q = searchQuery.trim().toLowerCase();
        return daySummary.movements.filter((m) => {
            if (typeFilter !== "ALL" && m.type !== typeFilter) return false;
            if (!q) return true;
            return (
                m.concept.toLowerCase().includes(q) ||
                m.category.toLowerCase().includes(q) ||
                (m.vehiclePlate && m.vehiclePlate.toLowerCase().includes(q)) ||
                (m.vehicleInfo && m.vehicleInfo.toLowerCase().includes(q)) ||
                (m.registeredBy && m.registeredBy.toLowerCase().includes(q))
            );
        });
    }, [daySummary, typeFilter, searchQuery]);

    // Arqueo calculation
    const countedPhysicalTotal = useMemo(() => {
        let sum = 0;
        for (const denom of DENOMINATIONS) {
            const count = parseInt(billCounts[denom] || "0", 10);
            if (Number.isFinite(count) && count > 0) {
                sum += denom * count;
            }
        }
        const coins = parseCurrencyInput(coinsAmount);
        if (Number.isFinite(coins) && coins > 0) {
            sum += coins;
        }
        return Math.round(sum * 100) / 100;
    }, [billCounts, coinsAmount]);

    const hasAnyArqueoInput = useMemo(() => {
        const coins = parseCurrencyInput(coinsAmount);
        return (
            Object.values(billCounts).some((v) => Number(v) > 0) ||
            (Number.isFinite(coins) && coins > 0)
        );
    }, [billCounts, coinsAmount]);

    const isToday = selectedDate === todayYMD;
    const cobrosCount = daySummary?.movements.filter((m) => m.type === "COBRO").length || 0;
    const gastosCount = daySummary?.movements.filter((m) => m.type === "GASTO").length || 0;

    return (
        <div className="min-h-screen bg-slate-50 text-slate-900 pb-28 sm:pb-16 selection:bg-[#f16315] selection:text-white">
            {/* Self-Contained Header (No links to other /os admin tools) */}
            <header className="bg-white/95 backdrop-blur-md border-b border-slate-200 sticky top-0 z-30">
                <div className="max-w-6xl mx-auto px-3.5 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                            src="/logo.png"
                            alt="CarMD"
                            className="h-8 sm:h-9 w-auto object-contain shrink-0"
                        />
                        <div className="h-6 w-px bg-slate-200 shrink-0" />
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <h1 className="text-sm sm:text-base font-black text-slate-900 tracking-tight leading-none truncate">
                                    CONTROL DE CAJA
                                </h1>
                                <span
                                    className={`h-2 w-2 rounded-full shrink-0 ${
                                        isDayClosed
                                            ? "bg-emerald-500"
                                            : "bg-[#f16315] animate-pulse"
                                    }`}
                                />
                            </div>
                            <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider mt-0.5 truncate">
                                Efectivo en Taller
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                        {daySummary && (
                            <span
                                className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border ${
                                    isDayClosed
                                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                        : "bg-orange-50 text-[#c2410c] border-orange-200"
                                }`}
                            >
                                {isDayClosed ? <Lock size={12} /> : <Unlock size={12} />}
                                {isDayClosed ? "Corte Cerrado" : "Caja Abierta"}
                            </span>
                        )}

                        <button
                            type="button"
                            onClick={() => fetchLedger(selectedDate, true)}
                            disabled={isRefreshing}
                            aria-label="Actualizar control de caja"
                            className="p-2.5 sm:px-3.5 sm:py-2 bg-slate-100 hover:bg-slate-200/80 text-slate-700 rounded-xl text-xs font-bold transition-[background-color,transform] duration-150 ease-out active:scale-[0.97] flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f16315]/50"
                        >
                            <RefreshCw
                                size={14}
                                className={isRefreshing ? "animate-spin text-[#f16315]" : "text-slate-600"}
                            />
                            <span className="hidden sm:inline">Actualizar</span>
                        </button>
                    </div>
                </div>
            </header>

            <main className="max-w-6xl mx-auto px-3.5 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-5 sm:space-y-6">
                {/* View Mode Tabs + Date Selector Bar */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    {/* View Switcher */}
                    <div className="flex bg-white p-1 rounded-2xl border border-slate-200/90 self-start">
                        <button
                            type="button"
                            onClick={() => setActiveView("daily")}
                            className={`flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f16315]/50 ${
                                activeView === "daily"
                                    ? "bg-[#f16315] text-white shadow-sm"
                                    : "text-slate-500 hover:text-slate-800 hover:bg-slate-50"
                            }`}
                        >
                            <Calendar size={14} />
                            Corte Diario
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveView("weekly")}
                            className={`flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f16315]/50 ${
                                activeView === "weekly"
                                    ? "bg-[#f16315] text-white shadow-sm"
                                    : "text-slate-500 hover:text-slate-800 hover:bg-slate-50"
                            }`}
                        >
                            <CalendarDays size={14} />
                            Resumen Semanal
                        </button>
                    </div>

                    {/* Date / Week Navigator */}
                    <div className="flex items-center gap-1.5 bg-white px-2 py-1.5 rounded-2xl border border-slate-200/90">
                        <button
                            type="button"
                            onClick={() =>
                                setSelectedDate((d) =>
                                    shiftYMD(d, activeView === "daily" ? -1 : -7)
                                )
                            }
                            aria-label={activeView === "daily" ? "Día anterior" : "Semana anterior"}
                            className="p-2 rounded-xl hover:bg-slate-100 text-slate-600 transition-[background-color,transform] duration-150 ease-out active:scale-[0.96] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f16315]/50"
                        >
                            <ChevronLeft size={18} />
                        </button>

                        <label className="relative flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-slate-50 cursor-pointer flex-1 justify-center min-w-[180px]">
                            <Calendar size={14} className="text-[#f16315] shrink-0" />
                            <span className="text-xs sm:text-sm font-black text-slate-900 whitespace-nowrap">
                                {activeView === "daily" ? (
                                    <>
                                        {isToday ? "Hoy · " : ""}
                                        {formatSpanishDateShort(selectedDate)}
                                    </>
                                ) : weekSummary ? (
                                    `${formatSpanishDateShort(weekSummary.weekStart)} – ${formatSpanishDateShort(weekSummary.weekEnd)}`
                                ) : (
                                    formatSpanishDateShort(selectedDate)
                                )}
                            </span>
                            <input
                                type="date"
                                aria-label="Seleccionar fecha"
                                value={selectedDate}
                                onChange={(e) => {
                                    if (e.target.value) setSelectedDate(e.target.value);
                                }}
                                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                            />
                        </label>

                        {!isToday && (
                            <button
                                type="button"
                                onClick={() => setSelectedDate(todayYMD)}
                                className="px-2.5 py-1 rounded-lg bg-orange-50 text-[#c2410c] border border-orange-200 text-[11px] font-black uppercase hover:bg-orange-100 transition-colors cursor-pointer"
                            >
                                Hoy
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={() =>
                                setSelectedDate((d) =>
                                    shiftYMD(d, activeView === "daily" ? 1 : 7)
                                )
                            }
                            aria-label={activeView === "daily" ? "Día siguiente" : "Semana siguiente"}
                            className="p-2 rounded-xl hover:bg-slate-100 text-slate-600 transition-[background-color,transform] duration-150 ease-out active:scale-[0.96] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f16315]/50"
                        >
                            <ChevronRight size={18} />
                        </button>
                    </div>
                </div>

                {/* Loading & Error States */}
                {isLoading ? (
                    <div className="bg-white rounded-2xl border border-slate-200/90 p-16 flex flex-col items-center justify-center gap-3">
                        <Loader2 size={30} className="text-[#f16315] animate-spin" />
                        <p className="text-sm font-bold text-slate-600">
                            Cargando control de caja...
                        </p>
                    </div>
                ) : loadError ? (
                    <div className="bg-rose-50 rounded-2xl border border-rose-200 p-8 text-center space-y-3">
                        <AlertTriangle size={28} className="text-rose-600 mx-auto" />
                        <p className="text-sm font-bold text-rose-800">{loadError}</p>
                        <button
                            type="button"
                            onClick={() => fetchLedger(selectedDate)}
                            className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                        >
                            Reintentar
                        </button>
                    </div>
                ) : activeView === "daily" && daySummary && weekSummary ? (
                    /* =====================================================================
                     * DAILY VIEW (CORTE DIARIO)
                     * ===================================================================== */
                    <div className="space-y-5">
                        {/* 4 Financial KPI Cards */}
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                            {/* 1. Caja Inicial */}
                            <div
                                className={`bg-white rounded-2xl p-4 sm:p-5 border flex flex-col justify-between ${
                                    daySummary.isAdjusted
                                        ? "border-amber-300"
                                        : "border-slate-200/90"
                                }`}
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                                        Caja Inicial
                                    </span>
                                    {isDayClosed ? (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[10px] font-bold">
                                            <Lock size={10} />
                                            Bloqueada
                                        </span>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => setAdjustModalOpen(true)}
                                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-orange-50 text-slate-700 hover:text-[#c2410c] text-[11px] font-bold transition-colors cursor-pointer"
                                        >
                                            <Pencil size={11} />
                                            <span>Editar</span>
                                        </button>
                                    )}
                                </div>

                                <div className="mt-3">
                                    <p className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums tracking-tight">
                                        {formatMXN(daySummary.effectiveInitial)}
                                    </p>
                                    <p className="text-[11px] font-semibold text-slate-500 mt-1 leading-snug">
                                        {daySummary.isAdjusted ? (
                                            <span className="text-amber-700 font-bold">
                                                Editada manualmente
                                            </span>
                                        ) : daySummary.carryoverFromDate ? (
                                            `Del corte ${formatSpanishDateShort(daySummary.carryoverFromDate)}`
                                        ) : isDayClosed ? (
                                            "Efectivo de apertura"
                                        ) : (
                                            "Toca Editar para fijar fondo"
                                        )}
                                    </p>
                                </div>
                            </div>

                            {/* 2. Cobros */}
                            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-emerald-200/90 flex flex-col justify-between">
                                <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                                        + Cobros
                                    </span>
                                    <span className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700">
                                        <ArrowDownLeft size={14} />
                                    </span>
                                </div>
                                <div className="mt-3">
                                    <p className="text-xl sm:text-2xl font-black text-emerald-700 tabular-nums tracking-tight">
                                        +{formatMXN(daySummary.totalCobros)}
                                    </p>
                                    <p className="text-[11px] font-semibold text-slate-500 mt-1">
                                        {cobrosCount} {cobrosCount === 1 ? "entrada" : "entradas"} hoy
                                    </p>
                                </div>
                            </div>

                            {/* 3. Gastos */}
                            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-rose-200/90 flex flex-col justify-between">
                                <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-rose-800">
                                        − Gastos
                                    </span>
                                    <span className="p-1.5 rounded-lg bg-rose-50 text-rose-700">
                                        <ArrowUpRight size={14} />
                                    </span>
                                </div>
                                <div className="mt-3">
                                    <p className="text-xl sm:text-2xl font-black text-rose-700 tabular-nums tracking-tight">
                                        -{formatMXN(daySummary.totalGastos)}
                                    </p>
                                    <p className="text-[11px] font-semibold text-slate-500 mt-1">
                                        {gastosCount} {gastosCount === 1 ? "salida" : "salidas"} hoy
                                    </p>
                                </div>
                            </div>

                            {/* 4. Saldo / Efectivo en Caja */}
                            <div className="bg-slate-900 rounded-2xl p-4 sm:p-5 flex flex-col justify-between text-white">
                                <div className="flex items-center justify-between gap-1">
                                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-orange-300">
                                        Efectivo en Caja
                                    </span>
                                    <span
                                        className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${
                                            isDayClosed
                                                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                                                : "bg-orange-500/20 text-orange-200 border border-orange-400/30"
                                        }`}
                                    >
                                        {isDayClosed ? "Cerrada" : "Abierta"}
                                    </span>
                                </div>
                                <div className="mt-3">
                                    <p className="text-xl sm:text-2xl font-black text-white tabular-nums tracking-tight">
                                        {formatMXN(daySummary.closingBalance)}
                                    </p>
                                    <p className="text-[11px] font-medium text-slate-300 mt-1">
                                        Inicial + Cobros − Gastos
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* Adjustment Transparency Banner (when Caja Inicial was edited) */}
                        {daySummary.isAdjusted && (
                            <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div className="flex items-start gap-2.5">
                                    <AlertTriangle
                                        size={17}
                                        className="text-amber-700 shrink-0 mt-0.5"
                                    />
                                    <div className="text-xs text-amber-950 leading-relaxed">
                                        <span className="font-black uppercase tracking-wide">
                                            Caja Inicial Ajustada:
                                        </span>{" "}
                                        {daySummary.carryoverFromDate ? (
                                            <>
                                                El corte anterior era{" "}
                                                <strong>{formatMXN(daySummary.autoInitial)}</strong> y se
                                                fijó en{" "}
                                                <strong>{formatMXN(daySummary.effectiveInitial)}</strong>.{" "}
                                            </>
                                        ) : (
                                            <>
                                                Fijada en{" "}
                                                <strong>{formatMXN(daySummary.effectiveInitial)}</strong>.{" "}
                                            </>
                                        )}
                                        <span className="font-semibold">
                                            Motivo: &ldquo;{daySummary.adjustmentReason || "Sin especificar"}&rdquo;
                                        </span>
                                        {daySummary.adjustedBy && (
                                            <span className="text-amber-800">
                                                {" "}
                                                ({daySummary.adjustedBy})
                                            </span>
                                        )}
                                    </div>
                                </div>
                                {!isDayClosed && (
                                    <button
                                        type="button"
                                        onClick={() => setAdjustModalOpen(true)}
                                        className="text-xs font-black text-amber-900 hover:text-amber-950 underline self-end sm:self-center shrink-0 cursor-pointer"
                                    >
                                        Modificar
                                    </button>
                                )}
                            </div>
                        )}

                        {/* LOCKED BANNER OR OPEN ACTION BUTTONS */}
                        {isDayClosed ? (
                            <div className="bg-white border-2 border-emerald-200 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                                <div className="flex items-start gap-3">
                                    <div className="p-2.5 rounded-xl bg-emerald-100 text-emerald-800 shrink-0">
                                        <Lock size={20} />
                                    </div>
                                    <div>
                                        <h2 className="text-sm sm:text-base font-black text-slate-900">
                                            La caja de este día está cerrada
                                        </h2>
                                        <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                                            El registro de cobros y gastos está bloqueado. Si necesitas
                                            meter otro movimiento o corregir algo, reabre la caja y al
                                            terminar vuelve a enviar el cierre.
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                                    <button
                                        type="button"
                                        disabled={isUpdatingStatus}
                                        onClick={() => handleToggleDayStatus("ABIERTA", false)}
                                        className="py-3 px-4 rounded-xl bg-[#f16315] hover:bg-[#dc560d] text-white text-xs font-black transition-[background-color,transform] duration-150 ease-out active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                                    >
                                        {isUpdatingStatus ? (
                                            <Loader2 size={15} className="animate-spin" />
                                        ) : (
                                            <Unlock size={15} />
                                        )}
                                        Reabrir Caja para Meter Movimientos
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => openShareModal("daily")}
                                        className="py-3 px-4 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-black transition-[background-color,transform] duration-150 ease-out active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
                                    >
                                        <MessageCircle size={15} />
                                        Enviar Cierre por WhatsApp
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div className="hidden sm:grid sm:grid-cols-3 gap-3">
                                <button
                                    type="button"
                                    onClick={() => openNewMovement("COBRO")}
                                    className="py-3.5 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm transition-[background-color,transform] duration-150 ease-out active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    <ArrowDownLeft size={18} />
                                    + Registrar Cobro
                                </button>

                                <button
                                    type="button"
                                    onClick={() => openNewMovement("GASTO")}
                                    className="py-3.5 px-5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-black text-sm transition-[background-color,transform] duration-150 ease-out active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    <ArrowUpRight size={18} />
                                    − Registrar Gasto
                                </button>

                                <button
                                    type="button"
                                    onClick={() => openShareModal("daily")}
                                    className="py-3.5 px-5 rounded-2xl bg-[#25D366] hover:bg-[#1ebe5d] text-white font-black text-sm transition-[background-color,transform] duration-150 ease-out active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    <MessageCircle size={18} />
                                    Compartir Corte por WhatsApp
                                </button>
                            </div>
                        )}

                        {/* Movements List Card */}
                        <section className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-6 space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div>
                                    <h2 className="text-base font-black text-slate-900 tracking-tight">
                                        Movimientos del Día
                                    </h2>
                                    <p className="text-xs text-slate-500 font-medium">
                                        {formatSpanishDateLong(daySummary.date)}
                                    </p>
                                </div>

                                {/* Filter Pills & Search */}
                                <div className="flex flex-wrap items-center gap-2">
                                    <div className="flex bg-slate-100 p-1 rounded-xl">
                                        {(
                                            [
                                                { id: "ALL", label: `Todos (${daySummary.movementsCount})` },
                                                { id: "COBRO", label: `Cobros (${cobrosCount})` },
                                                { id: "GASTO", label: `Gastos (${gastosCount})` },
                                            ] as const
                                        ).map((tab) => (
                                            <button
                                                key={tab.id}
                                                type="button"
                                                onClick={() => setTypeFilter(tab.id)}
                                                className={`px-3 py-1.5 rounded-lg text-[11px] font-black transition-colors cursor-pointer ${
                                                    typeFilter === tab.id
                                                        ? "bg-white text-slate-900 shadow-xs"
                                                        : "text-slate-600 hover:text-slate-900"
                                                }`}
                                            >
                                                {tab.label}
                                            </button>
                                        ))}
                                    </div>

                                    {daySummary.movementsCount > 2 && (
                                        <div className="relative flex-1 sm:w-52">
                                            <Search
                                                size={13}
                                                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                                            />
                                            <input
                                                type="text"
                                                placeholder="Buscar concepto o placa..."
                                                value={searchQuery}
                                                onChange={(e) => setSearchQuery(e.target.value)}
                                                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 focus:bg-white focus:border-[#f16315] focus:outline-none"
                                            />
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Movements Items */}
                            {filteredMovements.length === 0 ? (
                                <div className="py-12 px-4 text-center border border-dashed border-slate-200 rounded-2xl space-y-2.5 bg-slate-50/40">
                                    <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                                        <Receipt size={22} />
                                    </div>
                                    <div>
                                        <p className="text-sm font-bold text-slate-800">
                                            {daySummary.movementsCount === 0
                                                ? "Sin cobros ni gastos registrados en este día"
                                                : "Ningún movimiento coincide con tu búsqueda"}
                                        </p>
                                        <p className="text-xs text-slate-500 mt-1">
                                            {isDayClosed
                                                ? "Si necesitas registrar algo más, toca Reabrir Caja arriba."
                                                : "Usa + Cobro o − Gasto para registrar entradas, salidas y fotos de recibos."}
                                        </p>
                                    </div>
                                </div>
                            ) : (
                                <div className="divide-y divide-slate-100">
                                    {filteredMovements.map((mov) => {
                                        const isCobro = mov.type === "COBRO";
                                        const cleanedCar = cleanVehicleInfo(mov.vehicleInfo);
                                        return (
                                            <div
                                                key={mov.id}
                                                className="py-3.5 first:pt-1 last:pb-1 flex items-start justify-between gap-3"
                                            >
                                                <div className="flex items-start gap-3 min-w-0 flex-1">
                                                    {/* Icon */}
                                                    <div
                                                        className={`p-2.5 rounded-xl shrink-0 mt-0.5 ${
                                                            isCobro
                                                                ? "bg-emerald-50 text-emerald-700"
                                                                : "bg-rose-50 text-rose-700"
                                                        }`}
                                                    >
                                                        {isCobro ? (
                                                            <ArrowDownLeft size={17} />
                                                        ) : (
                                                            <ArrowUpRight size={17} />
                                                        )}
                                                    </div>

                                                    {/* Details */}
                                                    <div className="min-w-0 flex-1 space-y-1.5">
                                                        <div className="flex flex-wrap items-baseline gap-2">
                                                            <p className="text-sm font-extrabold text-slate-900 leading-snug">
                                                                {mov.concept}
                                                            </p>
                                                            {mov.time && (
                                                                <span className="text-[11px] font-bold text-slate-400 tabular-nums">
                                                                    {mov.time}
                                                                </span>
                                                            )}
                                                        </div>

                                                        {/* Badges row */}
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold">
                                                                {mov.category}
                                                            </span>

                                                            {mov.vehiclePlate && (
                                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-50 text-[#c2410c] border border-orange-200 text-[11px] font-bold">
                                                                    <Car size={11} />
                                                                    <span>{mov.vehiclePlate}</span>
                                                                    {cleanedCar && (
                                                                        <span className="font-medium text-slate-700 hidden sm:inline">
                                                                            · {cleanedCar}
                                                                        </span>
                                                                    )}
                                                                </span>
                                                            )}

                                                            {mov.photoUrl && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setLightboxPhoto({
                                                                            url: mov.photoUrl!,
                                                                            title: mov.concept,
                                                                            amount: mov.amount,
                                                                        })
                                                                    }
                                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold transition-colors cursor-pointer"
                                                                >
                                                                    <Camera size={11} />
                                                                    Ver Recibo
                                                                </button>
                                                            )}

                                                            {mov.registeredBy && (
                                                                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 font-medium">
                                                                    <User size={10} />
                                                                    {mov.registeredBy}
                                                                </span>
                                                            )}
                                                        </div>

                                                        {mov.vehiclePlate && cleanedCar && (
                                                            <p className="text-[11px] text-slate-500 font-medium sm:hidden">
                                                                {cleanedCar}
                                                            </p>
                                                        )}

                                                        {mov.editNotes && (
                                                            <p className="text-[11px] text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md inline-block font-medium">
                                                                Editado: {mov.editNotes}
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>

                                                {/* Amount + Actions (Hidden when day is closed) */}
                                                <div className="flex flex-col items-end gap-1.5 shrink-0">
                                                    <span
                                                        className={`text-sm sm:text-base font-black tabular-nums ${
                                                            isCobro
                                                                ? "text-emerald-700"
                                                                : "text-rose-700"
                                                        }`}
                                                    >
                                                        {isCobro
                                                            ? `+${formatMXN(mov.amount)}`
                                                            : `-${formatMXN(mov.amount)}`}
                                                    </span>

                                                    {!isDayClosed && (
                                                        <div className="flex items-center gap-1">
                                                            <button
                                                                type="button"
                                                                onClick={() => openEditMovement(mov)}
                                                                aria-label={`Editar ${mov.concept}`}
                                                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                                                            >
                                                                <Pencil size={14} />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => setDeletingMovement(mov)}
                                                                aria-label={`Eliminar ${mov.concept}`}
                                                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                                            >
                                                                <Trash2 size={14} />
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </section>

                        {/* End-of-Day Cut & Optional Physical Bill Counter */}
                        <section className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-6 space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div>
                                    <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                                        {isDayClosed ? (
                                            <Lock size={16} className="text-emerald-600" />
                                        ) : (
                                            <CheckCircle2 size={16} className="text-[#f16315]" />
                                        )}
                                        {isDayClosed
                                            ? "Corte Diario Cerrado"
                                            : "Cierre y Envío de Corte Diario"}
                                    </h3>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        {isDayClosed
                                            ? "Para modificar movimientos o agregar observaciones, reabre la caja."
                                            : "Verifica el efectivo físico y cierra el corte para mandarlo por WhatsApp."}
                                    </p>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => setShowArqueoHelper((v) => !v)}
                                    className="self-start sm:self-center px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                                >
                                    <Calculator size={14} className="text-[#f16315]" />
                                    {showArqueoHelper
                                        ? "Ocultar contador de billetes"
                                        : "Contar billetes / Arqueo"}
                                </button>
                            </div>

                            {/* Optional Collapsible Bill/Coin Counter */}
                            {showArqueoHelper && (
                                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                                    <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
                                        {DENOMINATIONS.map((denom) => (
                                            <div
                                                key={denom}
                                                className="bg-white p-2.5 rounded-xl border border-slate-200"
                                            >
                                                <label className="block text-[10px] font-black text-slate-500">
                                                    Billetes ${denom}
                                                </label>
                                                <input
                                                    type="number"
                                                    inputMode="numeric"
                                                    min="0"
                                                    placeholder="0"
                                                    value={billCounts[denom] || ""}
                                                    onChange={(e) =>
                                                        setBillCounts((prev) => ({
                                                            ...prev,
                                                            [denom]: e.target.value,
                                                        }))
                                                    }
                                                    className="w-full mt-1 text-sm font-black text-slate-900 focus:outline-none tabular-nums"
                                                />
                                            </div>
                                        ))}
                                        <div className="bg-white p-2.5 rounded-xl border border-slate-200 col-span-3 sm:col-span-1">
                                            <label className="block text-[10px] font-black text-slate-500">
                                                Monedas ($)
                                            </label>
                                            <div className="flex items-center mt-1">
                                                <span className="text-xs font-black text-slate-400 mr-0.5">
                                                    $
                                                </span>
                                                <input
                                                    type="text"
                                                    inputMode="decimal"
                                                    placeholder="0.00"
                                                    value={coinsAmount}
                                                    onChange={(e) =>
                                                        setCoinsAmount(
                                                            formatLiveCurrencyInput(e.target.value)
                                                        )
                                                    }
                                                    onBlur={() =>
                                                        setCoinsAmount((prev) =>
                                                            formatCurrencyOnBlur(prev)
                                                        )
                                                    }
                                                    className="w-full text-sm font-black text-slate-900 focus:outline-none tabular-nums"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {hasAnyArqueoInput && (
                                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 text-xs">
                                            <div>
                                                <span className="text-slate-600 font-semibold">
                                                    Efectivo contado:{" "}
                                                </span>
                                                <strong className="text-slate-900 font-black tabular-nums">
                                                    {formatMXN(countedPhysicalTotal)}
                                                </strong>
                                            </div>
                                            <div>
                                                {Math.abs(
                                                    countedPhysicalTotal - daySummary.closingBalance
                                                ) < 0.01 ? (
                                                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-black">
                                                        ¡Cuadra exacto con la caja!
                                                    </span>
                                                ) : (
                                                    <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 font-black tabular-nums">
                                                        Diferencia:{" "}
                                                        {countedPhysicalTotal -
                                                            daySummary.closingBalance >
                                                        0
                                                            ? `+${formatMXN(
                                                                  countedPhysicalTotal -
                                                                      daySummary.closingBalance
                                                              )}`
                                                            : formatMXN(
                                                                  countedPhysicalTotal -
                                                                      daySummary.closingBalance
                                                              )}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Optional Closing Notes */}
                            <div>
                                <label className="block text-[11px] font-extrabold text-slate-600 uppercase tracking-wider mb-1.5">
                                    Observaciones del cierre (Opcional)
                                </label>
                                <input
                                    type="text"
                                    disabled={isDayClosed}
                                    placeholder="Ej. Se dejaron $1,500 en billetes chicos para mañana / Todo cuadró bien"
                                    value={closingNotes}
                                    onChange={(e) => setClosingNotes(e.target.value)}
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-800 focus:bg-white focus:border-[#f16315] focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                                />
                            </div>

                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-1">
                                {isDayClosed ? (
                                    <>
                                        <button
                                            type="button"
                                            disabled={isUpdatingStatus}
                                            onClick={() => handleToggleDayStatus("ABIERTA", false)}
                                            className="px-4 py-3 rounded-xl bg-orange-50 hover:bg-orange-100 text-[#c2410c] border border-orange-200 text-xs font-black transition-[background-color,transform] duration-150 ease-out active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                                        >
                                            {isUpdatingStatus ? (
                                                <Loader2 size={15} className="animate-spin" />
                                            ) : (
                                                <Unlock size={15} />
                                            )}
                                            Reabrir Caja para Editar y Volver a Cerrar
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => openShareModal("daily")}
                                            className="px-5 py-3 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs sm:text-sm font-black transition-[background-color,transform] duration-150 ease-out active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
                                        >
                                            <Share2 size={16} />
                                            Volver a Enviar Cierre por WhatsApp
                                        </button>
                                    </>
                                ) : (
                                    <>
                                        <button
                                            type="button"
                                            onClick={() => openShareModal("daily")}
                                            className="px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-[background-color,transform] duration-150 ease-out active:scale-[0.98] flex items-center justify-center gap-1.5 cursor-pointer"
                                        >
                                            <Share2 size={15} />
                                            Vista Previa / Compartir Avance
                                        </button>
                                        <button
                                            type="button"
                                            disabled={isUpdatingStatus}
                                            onClick={() => handleToggleDayStatus("CERRADA", true)}
                                            className="px-5 py-3 rounded-xl bg-[#f16315] hover:bg-[#dc560d] text-white text-xs sm:text-sm font-black transition-[background-color,transform] duration-150 ease-out active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                                        >
                                            {isUpdatingStatus ? (
                                                <Loader2 size={16} className="animate-spin" />
                                            ) : (
                                                <CheckCircle2 size={16} />
                                            )}
                                            Cerrar Corte del Día y Enviar WhatsApp
                                        </button>
                                    </>
                                )}
                            </div>
                        </section>
                    </div>
                ) : activeView === "weekly" && weekSummary && daySummary ? (
                    /* =====================================================================
                     * WEEKLY VIEW (RESUMEN SEMANAL)
                     * ===================================================================== */
                    <div className="space-y-5">
                        {/* Weekly KPI Cards */}
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90">
                                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                                    Caja Inicial Semana
                                </span>
                                <p className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums mt-3">
                                    {formatMXN(weekSummary.openingBalance)}
                                </p>
                                <p className="text-[11px] font-semibold text-slate-500 mt-1">
                                    Inicio {formatSpanishDateShort(weekSummary.weekStart)}
                                </p>
                            </div>

                            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-emerald-200/90">
                                <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                                    + Cobros Semana
                                </span>
                                <p className="text-xl sm:text-2xl font-black text-emerald-700 tabular-nums mt-3">
                                    +{formatMXN(weekSummary.totalCobros)}
                                </p>
                                <p className="text-[11px] font-semibold text-slate-500 mt-1">
                                    Total entradas en efectivo
                                </p>
                            </div>

                            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-rose-200/90">
                                <span className="text-[11px] font-extrabold uppercase tracking-wider text-rose-800">
                                    − Gastos Semana
                                </span>
                                <p className="text-xl sm:text-2xl font-black text-rose-700 tabular-nums mt-3">
                                    -{formatMXN(weekSummary.totalGastos)}
                                </p>
                                <p className="text-[11px] font-semibold text-slate-500 mt-1">
                                    Total salidas en efectivo
                                </p>
                            </div>

                            <div className="bg-slate-900 rounded-2xl p-4 sm:p-5 text-white">
                                <span className="text-[11px] font-extrabold uppercase tracking-wider text-orange-300">
                                    Efectivo Final en Caja
                                </span>
                                <p className="text-xl sm:text-2xl font-black text-white tabular-nums mt-3">
                                    {formatMXN(weekSummary.closingBalance)}
                                </p>
                                <p className="text-[11px] font-medium text-slate-300 mt-1">
                                    {Math.abs(weekSummary.netIntraWeekAdjustments) >= 0.01
                                        ? `Incluye ajustes (${
                                              weekSummary.netIntraWeekAdjustments > 0 ? "+" : ""
                                          }${formatMXN(weekSummary.netIntraWeekAdjustments)})`
                                        : "Cierre acumulado semanal"}
                                </p>
                            </div>
                        </div>

                        {/* Share Weekly Banner */}
                        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <h2 className="text-base font-black text-slate-900">
                                    Reporte Semanal ({formatSpanishDateShort(weekSummary.weekStart)} al{" "}
                                    {formatSpanishDateShort(weekSummary.weekEnd)})
                                </h2>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Genera la imagen con el resumen de toda la semana y envíala por
                                    WhatsApp.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => openShareModal("weekly")}
                                className="py-3 px-5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs sm:text-sm font-black transition-[background-color,transform] duration-150 ease-out active:scale-[0.98] flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                            >
                                <MessageCircle size={18} />
                                Compartir Semana por WhatsApp
                            </button>
                        </div>

                        {/* Day-by-Day Breakdown Table */}
                        <div className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
                            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                                <h3 className="text-sm font-black text-slate-900">
                                    Desglose Día por Día
                                </h3>
                                <span className="text-[11px] font-semibold text-slate-500">
                                    Toca un día para abrir su corte
                                </span>
                            </div>

                            <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-slate-50 text-[10px] font-black text-slate-500 uppercase tracking-wider border-b border-slate-100">
                                            <th className="py-3 px-4">Día</th>
                                            <th className="py-3 px-4 text-right">Caja Inicial</th>
                                            <th className="py-3 px-4 text-right">+ Cobros</th>
                                            <th className="py-3 px-4 text-right">− Gastos</th>
                                            <th className="py-3 px-4 text-right">Cierre</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 text-xs">
                                        {weekSummary.days.map((d) => {
                                            const hasAct = d.movementsCount > 0 || d.isAdjusted;
                                            const isSelected = d.date === selectedDate;
                                            return (
                                                <tr
                                                    key={d.date}
                                                    onClick={() => {
                                                        setSelectedDate(d.date);
                                                        setActiveView("daily");
                                                    }}
                                                    className={`hover:bg-orange-50/40 transition-colors cursor-pointer ${
                                                        isSelected ? "bg-orange-50/30" : ""
                                                    }`}
                                                >
                                                    <td className="py-3.5 px-4 font-bold text-slate-800 whitespace-nowrap">
                                                        <div className="flex items-center gap-2">
                                                            <span>
                                                                {formatSpanishDateShort(d.date)}
                                                            </span>
                                                            {d.date === todayYMD && (
                                                                <span className="px-1.5 py-0.5 rounded bg-orange-100 text-[#c2410c] text-[9px] font-black uppercase">
                                                                    Hoy
                                                                </span>
                                                            )}
                                                            {d.status === "CERRADA" && (
                                                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black uppercase">
                                                                    Cerrada
                                                                </span>
                                                            )}
                                                            {d.isAdjusted && (
                                                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-black uppercase">
                                                                    Ajuste
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="py-3.5 px-4 text-right tabular-nums text-slate-600 font-semibold">
                                                        {formatMXN(d.effectiveInitial)}
                                                    </td>
                                                    <td
                                                        className={`py-3.5 px-4 text-right tabular-nums font-bold ${
                                                            d.totalCobros > 0
                                                                ? "text-emerald-700"
                                                                : "text-slate-300"
                                                        }`}
                                                    >
                                                        {d.totalCobros > 0
                                                            ? `+${formatMXN(d.totalCobros)}`
                                                            : "$0.00"}
                                                    </td>
                                                    <td
                                                        className={`py-3.5 px-4 text-right tabular-nums font-bold ${
                                                            d.totalGastos > 0
                                                                ? "text-rose-700"
                                                                : "text-slate-300"
                                                        }`}
                                                    >
                                                        {d.totalGastos > 0
                                                            ? `-${formatMXN(d.totalGastos)}`
                                                            : "$0.00"}
                                                    </td>
                                                    <td
                                                        className={`py-3.5 px-4 text-right tabular-nums font-black ${
                                                            hasAct
                                                                ? "text-slate-900"
                                                                : "text-slate-400"
                                                        }`}
                                                    >
                                                        {formatMXN(d.closingBalance)}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        {/* Categories Breakdown Grid */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {/* Gastos por categoría */}
                            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 space-y-3">
                                <h3 className="text-xs font-black text-rose-800 uppercase tracking-wider">
                                    Gastos de la Semana por Categoría
                                </h3>
                                {weekSummary.gastosByCategory.length === 0 ? (
                                    <p className="text-xs text-slate-500 py-4">
                                        Sin gastos registrados esta semana.
                                    </p>
                                ) : (
                                    <div className="space-y-3">
                                        {weekSummary.gastosByCategory.map((c) => {
                                            const pct =
                                                weekSummary.totalGastos > 0
                                                    ? Math.round(
                                                          (c.amount / weekSummary.totalGastos) *
                                                              100
                                                      )
                                                    : 0;
                                            return (
                                                <div key={c.category} className="space-y-1">
                                                    <div className="flex items-center justify-between text-xs">
                                                        <span className="font-bold text-slate-700">
                                                            {c.category}{" "}
                                                            <span className="text-slate-400">
                                                                ({c.count})
                                                            </span>
                                                        </span>
                                                        <span className="font-black text-rose-700 tabular-nums">
                                                            -{formatMXN(c.amount)}
                                                        </span>
                                                    </div>
                                                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                                                        <div
                                                            className="h-full bg-rose-500 rounded-full"
                                                            style={{ width: `${Math.max(4, pct)}%` }}
                                                        />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            {/* Cobros por categoría */}
                            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 space-y-3">
                                <h3 className="text-xs font-black text-emerald-800 uppercase tracking-wider">
                                    Cobros de la Semana por Categoría
                                </h3>
                                {weekSummary.cobrosByCategory.length === 0 ? (
                                    <p className="text-xs text-slate-500 py-4">
                                        Sin cobros registrados esta semana.
                                    </p>
                                ) : (
                                    <div className="space-y-3">
                                        {weekSummary.cobrosByCategory.map((c) => {
                                            const pct =
                                                weekSummary.totalCobros > 0
                                                    ? Math.round(
                                                          (c.amount / weekSummary.totalCobros) *
                                                              100
                                                      )
                                                    : 0;
                                            return (
                                                <div key={c.category} className="space-y-1">
                                                    <div className="flex items-center justify-between text-xs">
                                                        <span className="font-bold text-slate-700">
                                                            {c.category}{" "}
                                                            <span className="text-slate-400">
                                                                ({c.count})
                                                            </span>
                                                        </span>
                                                        <span className="font-black text-emerald-700 tabular-nums">
                                                            +{formatMXN(c.amount)}
                                                        </span>
                                                    </div>
                                                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                                                        <div
                                                            className="h-full bg-emerald-500 rounded-full"
                                                            style={{ width: `${Math.max(4, pct)}%` }}
                                                        />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Weekly Manual Adjustments Audit */}
                        {weekSummary.adjustments.length > 0 && (
                            <div className="bg-amber-50 rounded-2xl border border-amber-200 p-5 space-y-2.5">
                                <h3 className="text-xs font-black text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
                                    <AlertTriangle size={14} />
                                    Ajustes Manuales de Caja Inicial en la Semana
                                </h3>
                                <div className="space-y-1.5">
                                    {weekSummary.adjustments.map((a, idx) => (
                                        <div
                                            key={idx}
                                            className="text-xs text-amber-950 bg-white rounded-xl px-3.5 py-2.5 border border-amber-200/70 flex flex-wrap items-center justify-between gap-2"
                                        >
                                            <div>
                                                <strong>{formatSpanishDateShort(a.date)}:</strong>{" "}
                                                {formatMXN(a.previousAmount)} →{" "}
                                                <strong>{formatMXN(a.newAmount)}</strong> · Motivo:{" "}
                                                <em>&ldquo;{a.reason}&rdquo;</em>
                                            </div>
                                            {a.adjustedBy && (
                                                <span className="text-[11px] font-bold text-amber-800">
                                                    {a.adjustedBy}
                                                </span>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                ) : null}
            </main>

            {/* Mobile Sticky Bottom Quick-Action Bar */}
            {!isLoading && daySummary && (
                <div className="sm:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-3 py-2.5">
                    <div className="flex items-center gap-2 max-w-lg mx-auto">
                        {isDayClosed && activeView === "daily" ? (
                            <>
                                <button
                                    type="button"
                                    disabled={isUpdatingStatus}
                                    onClick={() => handleToggleDayStatus("ABIERTA", false)}
                                    className="flex-1 py-3 px-3 rounded-xl bg-[#f16315] text-white text-xs font-black flex items-center justify-center gap-1.5 active:scale-[0.97] transition-transform disabled:opacity-50"
                                >
                                    {isUpdatingStatus ? (
                                        <Loader2 size={15} className="animate-spin" />
                                    ) : (
                                        <Unlock size={15} />
                                    )}
                                    Reabrir Caja para Editar
                                </button>
                                <button
                                    type="button"
                                    onClick={() => openShareModal("daily")}
                                    aria-label="Enviar cierre por WhatsApp"
                                    className="py-3 px-4 rounded-xl bg-[#25D366] text-white text-xs font-black flex items-center justify-center gap-1.5 active:scale-[0.97] transition-transform"
                                >
                                    <MessageCircle size={17} />
                                </button>
                            </>
                        ) : (
                            <>
                                {!isDayClosed && (
                                    <>
                                        <button
                                            type="button"
                                            onClick={() => openNewMovement("COBRO")}
                                            className="flex-1 py-3 px-3 rounded-xl bg-emerald-600 text-white text-xs font-black flex items-center justify-center gap-1.5 active:scale-[0.97] transition-transform"
                                        >
                                            <ArrowDownLeft size={16} />
                                            + Cobro
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => openNewMovement("GASTO")}
                                            className="flex-1 py-3 px-3 rounded-xl bg-rose-600 text-white text-xs font-black flex items-center justify-center gap-1.5 active:scale-[0.97] transition-transform"
                                        >
                                            <ArrowUpRight size={16} />
                                            − Gasto
                                        </button>
                                    </>
                                )}
                                <button
                                    type="button"
                                    onClick={() =>
                                        openShareModal(activeView === "weekly" ? "weekly" : "daily")
                                    }
                                    aria-label="Compartir por WhatsApp"
                                    className={`${
                                        isDayClosed ? "flex-1" : ""
                                    } py-3 px-3.5 rounded-xl bg-[#25D366] text-white text-xs font-black flex items-center justify-center gap-1.5 active:scale-[0.97] transition-transform`}
                                >
                                    <MessageCircle size={17} />
                                    {isDayClosed && <span>Compartir Semana por WhatsApp</span>}
                                </button>
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* Modals */}
            {daySummary && (
                <>
                    <MovementModal
                        isOpen={movementModalOpen}
                        initialType={movementInitialType}
                        editingMovement={editingMovement}
                        selectedDate={selectedDate}
                        vehicles={vehicles}
                        defaultAuthor={defaultAuthor}
                        onClose={() => setMovementModalOpen(false)}
                        onSaved={handleLedgerUpdated}
                    />

                    <AdjustInitialModal
                        isOpen={adjustModalOpen}
                        day={daySummary}
                        defaultAuthor={defaultAuthor}
                        onClose={() => setAdjustModalOpen(false)}
                        onSaved={handleLedgerUpdated}
                    />
                </>
            )}

            {daySummary && weekSummary && (
                <ShareReportModal
                    isOpen={shareModalOpen}
                    initialMode={shareInitialMode}
                    day={daySummary}
                    week={weekSummary}
                    onClose={() => setShareModalOpen(false)}
                />
            )}

            {/* Delete Confirmation Modal */}
            <AnimatePresence>
                {deletingMovement && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.96 }}
                            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                            className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-xl border border-slate-200 space-y-4 text-center"
                        >
                            <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
                                <Trash2 size={22} />
                            </div>
                            <div>
                                <h3 className="text-base font-black text-slate-900">
                                    ¿Eliminar este movimiento?
                                </h3>
                                <p className="text-xs text-slate-600 mt-1">
                                    <strong>{deletingMovement.concept}</strong> por{" "}
                                    <strong>{formatMXN(deletingMovement.amount)}</strong> se quitará
                                    del corte.
                                </p>
                            </div>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => setDeletingMovement(null)}
                                    className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="button"
                                    disabled={isDeleting}
                                    onClick={handleDeleteConfirmed}
                                    className="flex-1 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                    {isDeleting ? (
                                        <Loader2 size={14} className="animate-spin" />
                                    ) : null}
                                    Eliminar
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Receipt Photo Lightbox */}
            <AnimatePresence>
                {lightboxPhoto && (
                    <div
                        onClick={() => setLightboxPhoto(null)}
                        className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
                    >
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.96 }}
                            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                            onClick={(e) => e.stopPropagation()}
                            className="bg-white rounded-2xl overflow-hidden max-w-2xl w-full shadow-2xl"
                        >
                            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                                <div className="min-w-0">
                                    <p className="text-sm font-black text-slate-900 truncate">
                                        {lightboxPhoto.title}
                                    </p>
                                    <p className="text-xs font-bold text-[#f16315] tabular-nums">
                                        {formatMXN(lightboxPhoto.amount)}
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <a
                                        href={lightboxPhoto.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        aria-label="Abrir imagen original"
                                        className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700"
                                    >
                                        <ExternalLink size={16} />
                                    </a>
                                    <button
                                        type="button"
                                        onClick={() => setLightboxPhoto(null)}
                                        aria-label="Cerrar visor"
                                        className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                                    >
                                        <X size={18} />
                                    </button>
                                </div>
                            </div>
                            <div className="bg-slate-900 max-h-[75vh] flex items-center justify-center p-2">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={lightboxPhoto.url}
                                    alt={lightboxPhoto.title}
                                    className="max-h-[70vh] w-auto object-contain rounded-lg"
                                />
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
}
