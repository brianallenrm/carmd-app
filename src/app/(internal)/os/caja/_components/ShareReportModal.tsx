"use client";

import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
    X,
    Share2,
    Download,
    Copy,
    Check,
    MessageCircle,
    Loader2,
    Calendar,
    CalendarDays,
    FileText,
} from "lucide-react";
import {
    CajaDaySummary,
    CajaWeekSummary,
    formatSpanishDateShort,
} from "@/types/caja";
import {
    buildDailyWhatsAppText,
    buildWeeklyWhatsAppText,
    generateDailyReportImage,
    generateWeeklyReportImage,
} from "@/lib/caja-report-image";

interface ShareReportModalProps {
    isOpen: boolean;
    initialMode: "daily" | "weekly";
    day: CajaDaySummary;
    week: CajaWeekSummary;
    onClose: () => void;
}

export default function ShareReportModal({
    isOpen,
    initialMode,
    day,
    week,
    onClose,
}: ShareReportModalProps) {
    const [mode, setMode] = useState<"daily" | "weekly">(initialMode);
    const [imageBlob, setImageBlob] = useState<Blob | null>(null);
    const [imageUrl, setImageUrl] = useState<string>("");
    const [filename, setFilename] = useState<string>("Corte_Caja.png");
    const [isGenerating, setIsGenerating] = useState(false);
    const [canNativeFileShare, setCanNativeFileShare] = useState(false);
    const [feedbackToast, setFeedbackToast] = useState<string | null>(null);
    const [showTextPreview, setShowTextPreview] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setMode(initialMode);
            setFeedbackToast(null);
        }
    }, [isOpen, initialMode]);

    const whatsappText =
        mode === "daily" ? buildDailyWhatsAppText(day) : buildWeeklyWhatsAppText(week);

    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;
        setIsGenerating(true);

        const run = async () => {
            try {
                const res =
                    mode === "daily"
                        ? await generateDailyReportImage(day)
                        : await generateWeeklyReportImage(week);
                if (cancelled) return;
                setImageBlob(res.blob);
                setImageUrl(res.dataUrl);
                setFilename(res.filename);

                // Detect if device supports sharing File + Text natively (iOS Safari, Android Chrome)
                try {
                    const testFile = new File([res.blob], res.filename, { type: "image/png" });
                    const supported =
                        typeof navigator !== "undefined" &&
                        typeof navigator.canShare === "function" &&
                        navigator.canShare({ files: [testFile] });
                    setCanNativeFileShare(Boolean(supported));
                } catch {
                    setCanNativeFileShare(false);
                }
            } catch (err) {
                console.error("Error generating report image:", err);
            } finally {
                if (!cancelled) setIsGenerating(false);
            }
        };

        run();
        return () => {
            cancelled = true;
        };
    }, [isOpen, mode, day, week]);

    if (!isOpen) return null;

    const showToast = (msg: string) => {
        setFeedbackToast(msg);
        setTimeout(() => setFeedbackToast(null), 4500);
    };

    const handlePrimaryWhatsAppShare = async () => {
        // 1. Mobile / Native File+Text Share (attaches both PNG and WhatsApp caption directly!)
        if (canNativeFileShare && imageBlob) {
            try {
                const file = new File([imageBlob], filename, { type: "image/png" });
                await navigator.share({
                    files: [file],
                    text: whatsappText,
                    title:
                        mode === "daily"
                            ? `Corte de Caja CarMD (${day.date})`
                            : `Resumen Semanal Caja CarMD`,
                });
                return;
            } catch (err: any) {
                // If user simply cancelled share sheet, don't fall through to popup
                if (err?.name === "AbortError") return;
            }
        }

        // 2. Desktop / Fallback: Copy image to clipboard (or download) + open WhatsApp with pre-filled text!
        let copiedImage = false;
        if (imageBlob && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
            try {
                await navigator.clipboard.write([
                    new ClipboardItem({ "image/png": imageBlob }),
                ]);
                copiedImage = true;
            } catch {
                copiedImage = false;
            }
        }

        if (!copiedImage && imageUrl) {
            // Download image automatically so they can drag it into WhatsApp
            const a = document.createElement("a");
            a.href = imageUrl;
            a.download = filename;
            a.click();
        }

        const waUrl = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;
        window.open(waUrl, "_blank", "noopener,noreferrer");

        if (copiedImage) {
            showToast(
                "¡Imagen copiada al portapapeles! En el chat de WhatsApp presiona Pegar (Ctrl+V o Cmd+V)."
            );
        } else {
            showToast("Se descargó la imagen y se abrió WhatsApp con el resumen listo.");
        }
    };

    const handleTextOnlyWhatsApp = () => {
        const waUrl = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;
        window.open(waUrl, "_blank", "noopener,noreferrer");
    };

    const handleDownloadImage = () => {
        if (!imageUrl) return;
        const a = document.createElement("a");
        a.href = imageUrl;
        a.download = filename;
        a.click();
        showToast("Imagen descargada correctamente.");
    };

    const handleCopyText = async () => {
        try {
            await navigator.clipboard.writeText(whatsappText);
            showToast("Texto del reporte copiado al portapapeles.");
        } catch {
            showToast("No se pudo copiar automáticamente.");
        }
    };

    return (
        <AnimatePresence>
            <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/65 backdrop-blur-sm p-0 sm:p-4">
                <motion.div
                    initial={{ opacity: 0, y: 20, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 12, scale: 0.97 }}
                    transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                    className="bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 max-h-[93vh] flex flex-col overflow-hidden"
                >
                    {/* Header */}
                    <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                        <div className="flex items-center gap-2.5">
                            <div className="p-2 rounded-xl bg-[#25D366] text-white shadow-sm">
                                <Share2 size={18} />
                            </div>
                            <div>
                                <h2 className="text-base font-black text-slate-900 leading-tight">
                                    Compartir Reporte por WhatsApp
                                </h2>
                                <p className="text-[11px] text-slate-500 font-semibold">
                                    Imagen de resumen + desglose en texto listo para enviar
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

                    {/* Mode Switcher: Daily vs Weekly */}
                    <div className="px-5 pt-3.5">
                        <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-2xl">
                            <button
                                type="button"
                                onClick={() => setMode("daily")}
                                className={`py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                                    mode === "daily"
                                        ? "bg-white text-slate-900 shadow-sm"
                                        : "text-slate-500 hover:text-slate-800"
                                }`}
                            >
                                <Calendar size={14} className="text-[#f16315]" />
                                Corte del Día ({formatSpanishDateShort(day.date)})
                            </button>
                            <button
                                type="button"
                                onClick={() => setMode("weekly")}
                                className={`py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                                    mode === "weekly"
                                        ? "bg-white text-slate-900 shadow-sm"
                                        : "text-slate-500 hover:text-slate-800"
                                }`}
                            >
                                <CalendarDays size={14} className="text-[#f16315]" />
                                Resumen Semanal
                            </button>
                        </div>
                    </div>

                    {/* Preview Content */}
                    <div className="p-5 overflow-y-auto space-y-4 flex-1">
                        {/* Image Card Preview */}
                        <div className="rounded-2xl border border-slate-200 bg-slate-100/80 p-2.5 overflow-hidden">
                            {isGenerating ? (
                                <div className="py-16 flex flex-col items-center justify-center gap-2">
                                    <Loader2 size={26} className="text-[#f16315] animate-spin" />
                                    <span className="text-xs font-bold text-slate-500">
                                        Generando imagen del corte...
                                    </span>
                                </div>
                            ) : imageUrl ? (
                                <img
                                    src={imageUrl}
                                    alt="Vista previa del reporte de caja"
                                    className="w-full h-auto rounded-xl shadow-sm mx-auto"
                                />
                            ) : null}
                        </div>

                        {/* Collapsible WhatsApp Text Preview */}
                        <div className="rounded-2xl border border-slate-200 bg-slate-50/60 overflow-hidden">
                            <button
                                type="button"
                                onClick={() => setShowTextPreview((v) => !v)}
                                className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-bold text-slate-600 hover:bg-slate-100/70 transition-colors cursor-pointer"
                            >
                                <span className="flex items-center gap-1.5">
                                    <FileText size={14} className="text-[#f16315]" />
                                    Ver texto que acompaña al mensaje
                                </span>
                                <span className="text-[11px] text-[#f16315]">
                                    {showTextPreview ? "Ocultar" : "Mostrar"}
                                </span>
                            </button>
                            {showTextPreview && (
                                <pre className="px-4 py-3 text-[11px] text-slate-700 whitespace-pre-wrap font-sans border-t border-slate-200 bg-white max-h-48 overflow-y-auto leading-relaxed">
                                    {whatsappText}
                                </pre>
                            )}
                        </div>

                        {feedbackToast && (
                            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 flex items-center gap-2">
                                <Check size={15} className="text-emerald-600 shrink-0" />
                                <span>{feedbackToast}</span>
                            </div>
                        )}
                    </div>

                    {/* Action Buttons Footer */}
                    <div className="p-4 border-t border-slate-100 bg-white space-y-2.5">
                        <button
                            type="button"
                            disabled={isGenerating}
                            onClick={handlePrimaryWhatsAppShare}
                            className="w-full py-3.5 px-5 rounded-2xl bg-[#25D366] hover:bg-[#1ebe5d] text-white text-sm font-black shadow-lg shadow-emerald-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                        >
                            <MessageCircle size={19} />
                            {canNativeFileShare
                                ? "Compartir Imagen + Texto por WhatsApp"
                                : "Copiar Imagen y Abrir WhatsApp"}
                        </button>

                        <div className="grid grid-cols-3 gap-2">
                            <button
                                type="button"
                                onClick={handleTextOnlyWhatsApp}
                                className="py-2.5 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                            >
                                <MessageCircle size={13} />
                                Solo Texto
                            </button>
                            <button
                                type="button"
                                onClick={handleDownloadImage}
                                disabled={!imageUrl}
                                className="py-2.5 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                            >
                                <Download size={13} />
                                Bajar Imagen
                            </button>
                            <button
                                type="button"
                                onClick={handleCopyText}
                                className="py-2.5 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                            >
                                <Copy size={13} />
                                Copiar Texto
                            </button>
                        </div>
                    </div>
                </motion.div>
            </div>
        </AnimatePresence>
    );
}
