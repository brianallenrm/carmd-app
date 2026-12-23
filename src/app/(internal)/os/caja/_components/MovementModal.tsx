"use client";

import React, { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
    X,
    ArrowDownLeft,
    ArrowUpRight,
    Car,
    Camera,
    Image as ImageIcon,
    Loader2,
    Sparkles,
    Trash2,
    Search,
    Check,
    AlertCircle,
    User,
} from "lucide-react";
import {
    CajaMovement,
    CajaMovementType,
    COBRO_CATEGORIES,
    GASTO_CATEGORIES,
    formatCurrencyOnBlur,
    formatLiveCurrencyInput,
    formatMXN,
    numberToCurrencyInput,
    parseCurrencyInput,
} from "@/types/caja";
import { compressImage, blobToBase64 } from "@/lib/image-utils";

export interface FloorVehicleOption {
    plates: string;
    brand: string;
    model: string;
    year: string;
    clientName: string;
    status: string;
    isActiveOnFloor: boolean;
    motivo?: string;
}

interface MovementModalProps {
    isOpen: boolean;
    initialType: CajaMovementType;
    editingMovement: CajaMovement | null;
    selectedDate: string;
    vehicles: FloorVehicleOption[];
    defaultAuthor: string;
    onClose: () => void;
    onSaved: (ledgerData: any, savedAuthor: string) => void;
}

export default function MovementModal({
    isOpen,
    initialType,
    editingMovement,
    selectedDate,
    vehicles,
    defaultAuthor,
    onClose,
    onSaved,
}: MovementModalProps) {
    const [type, setType] = useState<CajaMovementType>(initialType);
    const [amountStr, setAmountStr] = useState("");
    const [concept, setConcept] = useState("");
    const [category, setCategory] = useState("");
    const [vehiclePlate, setVehiclePlate] = useState("");
    const [vehicleInfo, setVehicleInfo] = useState("");
    const [showVehiclePicker, setShowVehiclePicker] = useState(false);
    const [vehicleQuery, setVehicleQuery] = useState("");
    const [photoUrl, setPhotoUrl] = useState("");
    const [registeredBy, setRegisteredBy] = useState(defaultAuthor);
    const [editReason, setEditReason] = useState("");

    const [isUploading, setIsUploading] = useState(false);
    const [isAnalyzingAI, setIsAnalyzingAI] = useState(false);
    const [aiHint, setAiHint] = useState<string | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!isOpen) return;
        setError(null);
        setAiHint(null);
        setVehicleQuery("");

        if (editingMovement) {
            setType(editingMovement.type);
            setAmountStr(numberToCurrencyInput(editingMovement.amount));
            setConcept(editingMovement.concept);
            setCategory(editingMovement.category);
            setVehiclePlate(editingMovement.vehiclePlate || "");
            setVehicleInfo(editingMovement.vehicleInfo || "");
            setShowVehiclePicker(Boolean(editingMovement.vehiclePlate));
            setPhotoUrl(editingMovement.photoUrl || "");
            setRegisteredBy(editingMovement.registeredBy || defaultAuthor);
            setEditReason("");
        } else {
            setType(initialType);
            setAmountStr("");
            setConcept("");
            setCategory(
                initialType === "COBRO"
                    ? COBRO_CATEGORIES[0]
                    : GASTO_CATEGORIES[0]
            );
            setVehiclePlate("");
            setVehicleInfo("");
            setShowVehiclePicker(false);
            setPhotoUrl("");
            setRegisteredBy(defaultAuthor);
            setEditReason("");
        }
    }, [isOpen, initialType, editingMovement, defaultAuthor]);

    const categories = type === "COBRO" ? COBRO_CATEGORIES : GASTO_CATEGORIES;

    const handleSwitchType = (nextType: CajaMovementType) => {
        setType(nextType);
        const validCats: readonly string[] =
            nextType === "COBRO" ? COBRO_CATEGORIES : GASTO_CATEGORIES;
        if (!validCats.includes(category)) {
            setCategory(validCats[0]);
        }
    };

    const filteredVehicles = useMemo(() => {
        const q = vehicleQuery.trim().toLowerCase();
        const list = vehicles.filter((v) => {
            if (!q) return true;
            return (
                v.plates.toLowerCase().includes(q) ||
                v.brand.toLowerCase().includes(q) ||
                v.model.toLowerCase().includes(q) ||
                v.clientName.toLowerCase().includes(q)
            );
        });
        // Active on floor first
        return list.sort((a, b) => Number(b.isActiveOnFloor) - Number(a.isActiveOnFloor));
    }, [vehicles, vehicleQuery]);

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setIsUploading(true);
        setError(null);
        setAiHint(null);

        try {
            const { blob, actualFormat } = await compressImage(file, {
                maxWidth: 1200,
                maxHeight: 1200,
                quality: 0.72,
                format: "image/webp",
            });

            const base64 = await blobToBase64(blob);
            const ext = actualFormat === "image/webp" ? "webp" : "jpg";
            const tag = type === "COBRO" ? "cobro" : "gasto";
            const filename = `${selectedDate}_${tag}_${Date.now()}.${ext}`;

            const res = await fetch("/api/photos/upload", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    image: base64,
                    filename,
                    folder: "caja/recibos",
                }),
            });

            const data = await res.json();
            if (!res.ok || !data.url) {
                throw new Error(data.error || "No se pudo subir la foto del recibo");
            }

            setPhotoUrl(data.url);
        } catch (err: any) {
            console.error("Receipt upload error:", err);
            setError(err?.message || "Error al subir la foto del recibo.");
        } finally {
            setIsUploading(false);
            e.target.value = "";
        }
    };

    const handleAnalyzeReceiptWithAI = async () => {
        if (!photoUrl || isAnalyzingAI) return;
        setIsAnalyzingAI(true);
        setAiHint(null);
        setError(null);

        try {
            const res = await fetch("/api/os/tickets/analyze", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ imageUrl: photoUrl, type: "refaccion" }),
            });
            const json = await res.json();
            if (!res.ok || !json.success || !json.data) {
                throw new Error(json.error || "No se pudieron leer datos del recibo");
            }

            const { supplier, description, cost } = json.data;
            const builtConcept = [supplier, description].filter(Boolean).join(" - ");
            if (builtConcept && !concept.trim()) {
                setConcept(builtConcept);
            }
            if (cost && (!amountStr || parseCurrencyInput(amountStr) <= 0 || isNaN(parseCurrencyInput(amountStr)))) {
                setAmountStr(numberToCurrencyInput(Number(cost)));
            }
            setAiHint(
                `Detectado: ${builtConcept || "Ticket"}${cost ? ` (${formatMXN(cost)})` : ""}`
            );
        } catch (err: any) {
            setError(err?.message || "No se pudo leer el recibo automáticamente. Llénalo manual.");
        } finally {
            setIsAnalyzingAI(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);

        const numericAmount = parseCurrencyInput(amountStr);
        if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
            setError("Ingresa un monto en efectivo mayor a $0.");
            return;
        }
        if (!concept.trim()) {
            setError("Escribe el concepto o descripción del movimiento.");
            return;
        }

        if (
            editingMovement &&
            Math.abs(numericAmount - editingMovement.amount) >= 0.01 &&
            !editReason.trim()
        ) {
            setError("Indica brevemente la razón por la que cambiaste el monto.");
            return;
        }

        setIsSaving(true);
        try {
            const endpoint = "/api/os/caja";
            const method = editingMovement ? "PUT" : "POST";
            const payload = editingMovement
                ? {
                      id: editingMovement.id,
                      date: selectedDate,
                      type,
                      category,
                      concept: concept.trim(),
                      amount: numericAmount,
                      vehiclePlate,
                      vehicleInfo,
                      photoUrl,
                      registeredBy: registeredBy.trim(),
                      editReason: editReason.trim(),
                  }
                : {
                      date: selectedDate,
                      type,
                      category,
                      concept: concept.trim(),
                      amount: numericAmount,
                      vehiclePlate,
                      vehicleInfo,
                      photoUrl,
                      registeredBy: registeredBy.trim(),
                  };

            const res = await fetch(endpoint, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Error al guardar el movimiento.");
            }

            onSaved(data, registeredBy.trim());
            onClose();
        } catch (err: any) {
            setError(err?.message || "Error de conexión al guardar.");
        } finally {
            setIsSaving(false);
        }
    };

    if (!isOpen) return null;

    const isCobro = type === "COBRO";
    const parsedEditAmount = parseCurrencyInput(amountStr);
    const amountChangedOnEdit =
        editingMovement &&
        Number.isFinite(parsedEditAmount) &&
        Math.abs(parsedEditAmount - editingMovement.amount) >= 0.01;

    return (
        <AnimatePresence>
            <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4">
                <motion.div
                    initial={{ opacity: 0, y: 30, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 30, scale: 0.98 }}
                    transition={{ duration: 0.2 }}
                    className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-100 max-h-[92vh] flex flex-col overflow-hidden"
                >
                    {/* Header */}
                    <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
                        <div className="flex items-center gap-2.5">
                            <div
                                className={`p-2 rounded-xl text-white shadow-sm ${
                                    isCobro ? "bg-emerald-600" : "bg-rose-600"
                                }`}
                            >
                                {isCobro ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}
                            </div>
                            <div>
                                <h2 className="text-base font-black text-slate-900 leading-tight">
                                    {editingMovement
                                        ? "Editar Movimiento"
                                        : isCobro
                                          ? "Registrar Cobro en Efectivo"
                                          : "Registrar Gasto en Efectivo"}
                                </h2>
                                <p className="text-[11px] text-slate-400 font-semibold">
                                    {isCobro
                                        ? "Dinero que entra a la caja del taller"
                                        : "Dinero que sale de la caja del taller"}
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                            <X size={20} />
                        </button>
                    </div>

                    {/* Body */}
                    <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-5 flex-1">
                        {/* Type Switcher */}
                        <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-2xl">
                            <button
                                type="button"
                                onClick={() => handleSwitchType("COBRO")}
                                className={`py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                                    isCobro
                                        ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/20"
                                        : "text-slate-500 hover:text-slate-800"
                                }`}
                            >
                                <ArrowDownLeft size={15} />
                                Cobro (+ Entrada)
                            </button>
                            <button
                                type="button"
                                onClick={() => handleSwitchType("GASTO")}
                                className={`py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                                    !isCobro
                                        ? "bg-rose-600 text-white shadow-md shadow-rose-600/20"
                                        : "text-slate-500 hover:text-slate-800"
                                }`}
                            >
                                <ArrowUpRight size={15} />
                                Gasto (- Salida)
                            </button>
                        </div>

                        {/* Amount Input */}
                        <div>
                            <label className="block text-[11px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                Monto en Efectivo *
                            </label>
                            <div
                                className={`relative flex items-center rounded-2xl border-2 px-4 py-3 transition-colors ${
                                    isCobro
                                        ? "bg-emerald-50/40 border-emerald-200 focus-within:border-emerald-500"
                                        : "bg-rose-50/40 border-rose-200 focus-within:border-rose-500"
                                }`}
                            >
                                <span
                                    className={`text-2xl font-black mr-1.5 select-none ${
                                        isCobro ? "text-emerald-600" : "text-rose-600"
                                    }`}
                                >
                                    {isCobro ? "+$" : "-$"}
                                </span>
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
                                    autoFocus={!editingMovement}
                                    className="w-full bg-transparent text-3xl font-black text-slate-900 placeholder:text-slate-300 focus:outline-none tabular-nums"
                                />
                                <span className="text-xs font-bold text-slate-400 ml-2">MXN</span>
                            </div>
                        </div>

                        {/* Concept */}
                        <div>
                            <label className="block text-[11px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                Concepto / Descripción *
                            </label>
                            <input
                                type="text"
                                placeholder={
                                    isCobro
                                        ? "Ej. Pago de afinación mayor / Anticipo frenos"
                                        : "Ej. Balatas AutoZone / Jabón y cloro / Pago internet"
                                }
                                value={concept}
                                onChange={(e) => setConcept(e.target.value)}
                                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#f16315] focus:outline-none transition-all"
                            />
                        </div>

                        {/* Categories (1-tap chips) */}
                        <div>
                            <label className="block text-[11px] font-black text-slate-500 uppercase tracking-wider mb-2">
                                Categoría
                            </label>
                            <div className="flex flex-wrap gap-1.5">
                                {categories.map((cat) => {
                                    const active = category === cat;
                                    return (
                                        <button
                                            key={cat}
                                            type="button"
                                            onClick={() => setCategory(cat)}
                                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                                                active
                                                    ? isCobro
                                                        ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                                                        : "bg-rose-600 text-white border-rose-600 shadow-sm"
                                                    : "bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                                            }`}
                                        >
                                            {cat}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Optional Floor Vehicle Link */}
                        <div className="rounded-2xl border border-slate-200 p-3.5 bg-slate-50/50 space-y-2.5">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <Car size={16} className="text-[#f16315]" />
                                    <span className="text-xs font-black text-slate-700 uppercase tracking-wide">
                                        ¿Relacionado a un auto en piso?
                                    </span>
                                </div>
                                <span className="text-[10px] font-bold text-slate-400 uppercase">
                                    Opcional
                                </span>
                            </div>

                            {vehiclePlate ? (
                                <div className="flex items-center justify-between gap-2 bg-orange-50 border border-orange-200 rounded-xl px-3 py-2.5">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <span className="px-2 py-0.5 bg-[#f16315] text-white rounded-md text-xs font-black tracking-wider">
                                                {vehiclePlate}
                                            </span>
                                            <span className="text-xs font-bold text-slate-800 truncate">
                                                {vehicleInfo || "Vehículo vinculado"}
                                            </span>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setVehiclePlate("");
                                            setVehicleInfo("");
                                        }}
                                        className="text-xs font-bold text-orange-700 hover:text-orange-900 px-2 py-1 rounded-lg hover:bg-orange-100 shrink-0 cursor-pointer"
                                    >
                                        Quitar
                                    </button>
                                </div>
                            ) : !showVehiclePicker ? (
                                <div className="flex items-center justify-between gap-2">
                                    <p className="text-xs text-slate-500">
                                        Sin auto (insumos del taller, luz, internet, general)
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => setShowVehiclePicker(true)}
                                        className="px-3 py-1.5 bg-white hover:bg-orange-50 text-[#f16315] border border-orange-200 rounded-xl text-xs font-bold transition-colors shrink-0 cursor-pointer"
                                    >
                                        + Elegir Auto
                                    </button>
                                </div>
                            ) : (
                                <div className="space-y-2 pt-1">
                                    <div className="relative">
                                        <Search
                                            size={14}
                                            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                                        />
                                        <input
                                            type="text"
                                            placeholder="Buscar por placa, auto o cliente..."
                                            value={vehicleQuery}
                                            onChange={(e) => setVehicleQuery(e.target.value)}
                                            className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:border-[#f16315] focus:outline-none"
                                        />
                                    </div>

                                    <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
                                        {filteredVehicles.length === 0 ? (
                                            <p className="text-xs text-slate-400 text-center py-3">
                                                No se encontraron vehículos recientes.
                                            </p>
                                        ) : (
                                            filteredVehicles.map((v) => {
                                                const desc = `${v.brand} ${v.model} ${v.year}`.trim();
                                                const fullInfo = v.clientName
                                                    ? `${desc} • ${v.clientName}`
                                                    : desc;
                                                return (
                                                    <button
                                                        key={`${v.plates}_${v.clientName}`}
                                                        type="button"
                                                        onClick={() => {
                                                            setVehiclePlate(v.plates);
                                                            setVehicleInfo(fullInfo);
                                                            setShowVehiclePicker(false);
                                                        }}
                                                        className="w-full text-left px-3 py-2 rounded-xl bg-white hover:bg-orange-50 border border-slate-100 hover:border-orange-200 transition-all flex items-center justify-between gap-2 cursor-pointer"
                                                    >
                                                        <div className="min-w-0">
                                                            <div className="flex items-center gap-2">
                                                                <span className="font-mono text-xs font-black text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
                                                                    {v.plates}
                                                                </span>
                                                                <span className="text-xs font-bold text-slate-800 truncate">
                                                                    {desc}
                                                                </span>
                                                            </div>
                                                            {v.clientName && (
                                                                <p className="text-[11px] text-slate-400 truncate mt-0.5">
                                                                    {v.clientName}
                                                                </p>
                                                            )}
                                                        </div>
                                                        {v.isActiveOnFloor ? (
                                                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold shrink-0">
                                                                En Piso
                                                            </span>
                                                        ) : (
                                                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold shrink-0">
                                                                Reciente
                                                            </span>
                                                        )}
                                                    </button>
                                                );
                                            })
                                        )}
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => setShowVehiclePicker(false)}
                                        className="text-[11px] font-bold text-slate-400 hover:text-slate-600 cursor-pointer"
                                    >
                                        Cancelar selección de auto
                                    </button>
                                </div>
                            )}
                        </div>

                        {/* Optional Receipt Photo */}
                        <div className="rounded-2xl border border-slate-200 p-3.5 bg-slate-50/50 space-y-3">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <Camera size={16} className="text-[#f16315]" />
                                    <span className="text-xs font-black text-slate-700 uppercase tracking-wide">
                                        Foto de Recibo / Comprobante
                                    </span>
                                </div>
                                <span className="text-[10px] font-bold text-slate-400 uppercase">
                                    Opcional
                                </span>
                            </div>

                            {isUploading ? (
                                <div className="py-6 flex flex-col items-center justify-center gap-2 bg-white rounded-xl border border-slate-200">
                                    <Loader2 size={22} className="text-[#f16315] animate-spin" />
                                    <span className="text-xs font-bold text-slate-600">
                                        Comprimiendo y subiendo recibo a la nube...
                                    </span>
                                </div>
                            ) : photoUrl ? (
                                <div className="space-y-2">
                                    <div className="relative rounded-xl overflow-hidden border border-emerald-200 bg-slate-900 aspect-video max-h-44">
                                        <img
                                            src={photoUrl}
                                            alt="Recibo adjunto"
                                            className="w-full h-full object-contain"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setPhotoUrl("");
                                                setAiHint(null);
                                            }}
                                            className="absolute top-2 right-2 p-2 bg-rose-600 hover:bg-rose-700 text-white rounded-full shadow-lg cursor-pointer"
                                            title="Quitar foto"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>

                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                                            <Check size={13} /> Foto guardada en la nube
                                        </span>
                                        <button
                                            type="button"
                                            onClick={handleAnalyzeReceiptWithAI}
                                            disabled={isAnalyzingAI}
                                            className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                                        >
                                            {isAnalyzingAI ? (
                                                <>
                                                    <Loader2 size={12} className="animate-spin" />
                                                    Leyendo ticket...
                                                </>
                                            ) : (
                                                <>
                                                    <Sparkles size={12} />
                                                    Autocompletar con IA
                                                </>
                                            )}
                                        </button>
                                    </div>

                                    {aiHint && (
                                        <p className="text-[11px] font-semibold text-indigo-700 bg-indigo-50/70 px-2.5 py-1.5 rounded-lg">
                                            {aiHint}
                                        </p>
                                    )}
                                </div>
                            ) : (
                                <div className="grid grid-cols-2 gap-2">
                                    <label className="cursor-pointer py-3 px-3 rounded-xl border-2 border-dashed border-slate-200 hover:border-[#f16315] bg-white hover:bg-orange-50/30 flex items-center justify-center gap-2 text-xs font-bold text-slate-600 hover:text-[#f16315] transition-all">
                                        <Camera size={16} />
                                        <span>Tomar Foto</span>
                                        <input
                                            type="file"
                                            accept="image/*"
                                            capture="environment"
                                            className="hidden"
                                            onChange={handleFileUpload}
                                        />
                                    </label>
                                    <label className="cursor-pointer py-3 px-3 rounded-xl border-2 border-dashed border-slate-200 hover:border-[#f16315] bg-white hover:bg-orange-50/30 flex items-center justify-center gap-2 text-xs font-bold text-slate-600 hover:text-[#f16315] transition-all">
                                        <ImageIcon size={16} />
                                        <span>Galería / Archivo</span>
                                        <input
                                            type="file"
                                            accept="image/*"
                                            className="hidden"
                                            onChange={handleFileUpload}
                                        />
                                    </label>
                                </div>
                            )}
                        </div>

                        {/* Responsible Person */}
                        <div>
                            <label className="block text-[11px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                Registrado por (Encargado)
                            </label>
                            <div className="relative">
                                <User
                                    size={15}
                                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                                />
                                <input
                                    type="text"
                                    placeholder="Nombre de quien registra"
                                    value={registeredBy}
                                    onChange={(e) => setRegisteredBy(e.target.value)}
                                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-xs font-bold text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-[#f16315] focus:outline-none"
                                />
                            </div>
                        </div>

                        {/* Edit Reason when editing existing movement */}
                        {editingMovement && (
                            <div>
                                <label className="block text-[11px] font-black text-amber-700 uppercase tracking-wider mb-1.5">
                                    Motivo de edición {amountChangedOnEdit ? "*" : "(Opcional)"}
                                </label>
                                <input
                                    type="text"
                                    placeholder="Ej. Corrección de monto en recibo / Se anexó foto"
                                    value={editReason}
                                    onChange={(e) => setEditReason(e.target.value)}
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-amber-200 bg-amber-50/40 text-xs font-semibold text-slate-800 focus:bg-white focus:border-amber-500 focus:outline-none"
                                />
                            </div>
                        )}

                        {error && (
                            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2 text-xs font-bold text-rose-700">
                                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                                <span>{error}</span>
                            </div>
                        )}

                        {/* Submit Footer */}
                        <div className="pt-1 flex gap-2.5">
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-4 py-3.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold transition-colors cursor-pointer"
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                disabled={isSaving || isUploading}
                                className={`flex-1 py-3.5 px-5 rounded-2xl text-white text-sm font-black shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
                                    isCobro
                                        ? "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/25"
                                        : "bg-rose-600 hover:bg-rose-700 shadow-rose-600/25"
                                }`}
                            >
                                {isSaving ? (
                                    <>
                                        <Loader2 size={18} className="animate-spin" />
                                        Guardando...
                                    </>
                                ) : editingMovement ? (
                                    "Guardar Cambios"
                                ) : isCobro ? (
                                    "Guardar Cobro"
                                ) : (
                                    "Guardar Gasto"
                                )}
                            </button>
                        </div>
                    </form>
                </motion.div>
            </div>
        </AnimatePresence>
    );
}
