"use client";

import { useEffect, useState, useCallback } from "react";
import { PageTransition } from "@/components/motion/PageTransition";
import { AnimatedCard } from "@/components/motion/AnimatedCard";
import {
  Link2,
  MessageCircle,
  Mail,
  Send,
  Video,
  Eye,
  EyeOff,
  Save,
  Loader2,
  CheckCircle2,
  XCircle,
  Trash2,
  Zap,
  ArrowLeft,
  Info,
  Shield,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import {
  getAccountsAction,
  upsertAccountAction,
  deleteAccountAction,
  testAccountAction,
} from "@/lib/accountActions";
import type { PlatformAccount, PlatformType } from "@/types/accounts";
import { QRConnector } from "@/components/whatsapp/QRConnector";

/* ------------------------------------------------------------------ */
/*  Platform card configuration                                        */
/* ------------------------------------------------------------------ */

interface PlatformCardDef {
  platform: PlatformType;
  title: string;
  description: string;
  icon: React.ReactNode;
  colorClass: string;
  iconBg: string;
  note?: string;
}

const PLATFORM_CARDS: PlatformCardDef[] = [
  {
    platform: "whatsapp",
    title: "WhatsApp",
    description: "Conexion via QR para mensajeria directa y chatbot",
    icon: <MessageCircle size={22} />,
    colorClass: "text-[#25D366]",
    iconBg: "bg-[#25D366]/10 dark:bg-[#25D366]/20",
  },
  {
    platform: "twitter",
    title: "X (Twitter)",
    description: "Publicacion y monitoreo de tweets",
    icon: <svg viewBox="0 0 24 24" fill="currentColor" className="w-[22px] h-[22px]"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>,
    colorClass: "text-gray-900 dark:text-white",
    iconBg: "bg-gray-100 dark:bg-white/10",
  },
  {
    platform: "meta",
    title: "Meta (Facebook)",
    description: "Administracion de pagina y publicaciones",
    icon: <svg viewBox="0 0 24 24" fill="currentColor" className="w-[22px] h-[22px]"><path d="M12 2.04c-5.5 0-10 4.49-10 10.02 0 5 3.66 9.15 8.44 9.9v-7H7.9v-2.9h2.54V9.85c0-2.51 1.49-3.89 3.78-3.89 1.09 0 2.23.19 2.23.19v2.47h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.45 2.9h-2.33v7a10 10 0 008.44-9.9c0-5.53-4.5-10.02-10-10.02z"/></svg>,
    colorClass: "text-[#1877F2]",
    iconBg: "bg-[#1877F2]/10 dark:bg-[#1877F2]/20",
  },
  {
    platform: "instagram",
    title: "Instagram",
    description: "Cuenta de negocio para publicaciones y monitoreo",
    icon: <svg viewBox="0 0 24 24" fill="currentColor" className="w-[22px] h-[22px]"><path d="M12 2c2.717 0 3.056.01 4.122.06 1.065.05 1.79.217 2.428.465.66.254 1.216.598 1.772 1.153a4.908 4.908 0 011.153 1.772c.247.637.415 1.363.465 2.428.047 1.066.06 1.405.06 4.122 0 2.717-.01 3.056-.06 4.122-.05 1.065-.218 1.79-.465 2.428a4.883 4.883 0 01-1.153 1.772 4.915 4.915 0 01-1.772 1.153c-.637.247-1.363.415-2.428.465-1.066.047-1.405.06-4.122.06-2.717 0-3.056-.01-4.122-.06-1.065-.05-1.79-.218-2.428-.465a4.89 4.89 0 01-1.772-1.153 4.904 4.904 0 01-1.153-1.772c-.248-.637-.415-1.363-.465-2.428C2.013 15.056 2 14.717 2 12c0-2.717.01-3.056.06-4.122.05-1.066.217-1.79.465-2.428a4.88 4.88 0 011.153-1.772A4.897 4.897 0 015.45 2.525c.638-.248 1.362-.415 2.428-.465C8.944 2.013 9.283 2 12 2zm0 5a5 5 0 100 10 5 5 0 000-10zm0 2a3 3 0 110 6 3 3 0 010-6zm5.25-3.5a1.25 1.25 0 10-2.5 0 1.25 1.25 0 002.5 0z"/></svg>,
    colorClass: "text-[#E4405F]",
    iconBg: "bg-[#E4405F]/10 dark:bg-[#E4405F]/20",
    note: "Comparte autenticacion con Meta. Configure primero la cuenta de Meta.",
  },
  {
    platform: "email",
    title: "Email (Resend)",
    description: "Envio de correos, briefs y notificaciones",
    icon: <Mail size={22} />,
    colorClass: "text-campaign-primary dark:text-cyan-400",
    iconBg: "bg-campaign-primary/10 dark:bg-cyan-500/20",
  },
  {
    platform: "telegram",
    title: "Telegram Bot",
    description: "Bot para alertas y distribucion de briefs",
    icon: <Send size={22} />,
    colorClass: "text-[#0088CC]",
    iconBg: "bg-[#0088CC]/10 dark:bg-[#0088CC]/20",
  },
  {
    platform: "youtube",
    title: "YouTube",
    description: "Monitoreo de canal y comentarios",
    icon: <Video size={22} />,
    colorClass: "text-[#FF0000]",
    iconBg: "bg-[#FF0000]/10 dark:bg-[#FF0000]/20",
  },
];

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export default function AccountsPageClient() {
  const [accounts, setAccounts] = useState<PlatformAccount[]>([]);
  const [fields, setFields] = useState<Record<string, { key: string; label: string; sensitive: boolean }[]>>({});
  const [loading, setLoading] = useState(true);

  // Per-platform local config state (for editing)
  const [editConfigs, setEditConfigs] = useState<Record<string, Record<string, string>>>({});
  const [showPasswords, setShowPasswords] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [testing, setTesting] = useState<Record<string, boolean>>({});
  const [deleting, setDeleting] = useState<Record<string, boolean>>({});
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; message: string }>>({});

  const fetchAccounts = useCallback(async () => {
    try {
      const data = await getAccountsAction();
      setAccounts(data.accounts);
      setFields(data.fields);

      // Initialize edit configs from existing accounts
      const configs: Record<string, Record<string, string>> = {};
      for (const acc of data.accounts) {
        configs[acc.platform] = { ...acc.config };
      }
      setEditConfigs(configs);
    } catch (e) {
      console.error("Error fetching accounts:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  const getAccountForPlatform = (platform: PlatformType): PlatformAccount | undefined =>
    accounts.find((a) => a.platform === platform);

  const getEditConfig = (platform: PlatformType): Record<string, string> =>
    editConfigs[platform] || {};

  const updateField = (platform: PlatformType, key: string, value: string) => {
    setEditConfigs((prev) => ({
      ...prev,
      [platform]: { ...prev[platform], [key]: value },
    }));
  };

  const handleSave = async (platform: PlatformType) => {
    setSaving((p) => ({ ...p, [platform]: true }));
    try {
      const config = getEditConfig(platform);
      const result = await upsertAccountAction(platform, config);
      setAccounts((prev) => {
        const idx = prev.findIndex((a) => a.platform === platform);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = result;
          return next;
        }
        return [...prev, result];
      });
      // Update edit config with masked values from response
      setEditConfigs((prev) => ({
        ...prev,
        [platform]: { ...result.config },
      }));
      toast.success("Cuenta guardada exitosamente");
    } catch {
      toast.error("Error al guardar la cuenta");
    } finally {
      setSaving((p) => ({ ...p, [platform]: false }));
    }
  };

  const handleTest = async (platform: PlatformType) => {
    setTesting((p) => ({ ...p, [platform]: true }));
    setTestResults((p) => ({ ...p, [platform]: undefined as never }));
    try {
      const result = await testAccountAction(platform);
      setTestResults((p) => ({ ...p, [platform]: result }));
      if (result.ok) {
        toast.success(result.message);
      } else {
        toast.error(result.message);
      }
    } catch {
      toast.error("Error al probar conexion");
    } finally {
      setTesting((p) => ({ ...p, [platform]: false }));
    }
  };

  const handleDelete = async (platform: PlatformType) => {
    if (!confirm(`Desconectar ${platform}? Se eliminaran las credenciales guardadas.`)) return;
    setDeleting((p) => ({ ...p, [platform]: true }));
    try {
      await deleteAccountAction(platform);
      setAccounts((prev) => prev.filter((a) => a.platform !== platform));
      setEditConfigs((prev) => {
        const next = { ...prev };
        delete next[platform];
        return next;
      });
      setTestResults((prev) => {
        const next = { ...prev };
        delete next[platform];
        return next;
      });
      toast.success("Cuenta desconectada");
    } catch {
      toast.error("Error al desconectar cuenta");
    } finally {
      setDeleting((p) => ({ ...p, [platform]: false }));
    }
  };

  const togglePasswordVisibility = (platform: PlatformType) => {
    setShowPasswords((p) => ({ ...p, [platform]: !p[platform] }));
  };

  /* ---------------------------------------------------------------- */
  /*  Render                                                           */
  /* ---------------------------------------------------------------- */

  return (
    <PageTransition>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Header */}
        <div className="flex items-center gap-4">
          <Link
            href="/seguridad"
            className="p-2 rounded-xl bg-white dark:bg-[#162036] border border-gray-100 dark:border-[#1e3054] hover:shadow-md transition-all"
          >
            <ArrowLeft size={18} className="text-campaign-text-sec" />
          </Link>
          <div>
            <h1 className="text-2xl font-black text-campaign-text dark:text-foreground tracking-tight">
              Conexion de Cuentas
            </h1>
            <p className="text-sm text-campaign-text-sec mt-1">
              Configure las cuentas de plataformas para publicacion, monitoreo y comunicacion
            </p>
          </div>
        </div>

        {/* Info banner */}
        <div className="bg-gradient-to-r from-campaign-primary/5 to-campaign-primary/10 dark:from-cyan-900/20 dark:to-blue-900/20 rounded-2xl p-5 border border-campaign-primary/10 dark:border-cyan-800/30 flex items-start gap-4">
          <div className="p-2 rounded-xl bg-campaign-primary/10 dark:bg-cyan-500/20">
            <Shield size={20} className="text-campaign-primary dark:text-cyan-400" />
          </div>
          <div>
            <p className="text-sm font-bold text-campaign-text dark:text-foreground">
              Credenciales seguras
            </p>
            <p className="text-xs text-campaign-text-sec mt-1">
              Las claves API y tokens se almacenan de forma segura y se muestran enmascaradas.
              Solo los administradores pueden ver y modificar estas configuraciones.
            </p>
          </div>
        </div>

        {/* Platform cards grid */}
        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {[...Array(7)].map((_, i) => (
              <div key={i} className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6 h-64 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {PLATFORM_CARDS.map((card, index) => (
              <AnimatedCard key={card.platform} index={index}>
                {card.platform === "whatsapp" ? (
                  <WhatsAppCard card={card} />
                ) : card.platform === "telegram" ? (
                  <TelegramCard
                    card={card}
                    account={getAccountForPlatform(card.platform)}
                    editConfig={getEditConfig(card.platform)}
                    showPassword={showPasswords[card.platform] || false}
                    isSaving={saving[card.platform] || false}
                    isTesting={testing[card.platform] || false}
                    isDeleting={deleting[card.platform] || false}
                    testResult={testResults[card.platform]}
                    onFieldChange={(key, value) => updateField(card.platform, key, value)}
                    onSave={() => handleSave(card.platform)}
                    onTest={() => handleTest(card.platform)}
                    onDelete={() => handleDelete(card.platform)}
                    onTogglePassword={() => togglePasswordVisibility(card.platform)}
                  />
                ) : (
                  <PlatformConfigCard
                    card={card}
                    account={getAccountForPlatform(card.platform)}
                    platformFields={fields[card.platform] || []}
                    editConfig={getEditConfig(card.platform)}
                    showPassword={showPasswords[card.platform] || false}
                    isSaving={saving[card.platform] || false}
                    isTesting={testing[card.platform] || false}
                    isDeleting={deleting[card.platform] || false}
                    testResult={testResults[card.platform]}
                    onFieldChange={(key, value) => updateField(card.platform, key, value)}
                    onSave={() => handleSave(card.platform)}
                    onTest={() => handleTest(card.platform)}
                    onDelete={() => handleDelete(card.platform)}
                    onTogglePassword={() => togglePasswordVisibility(card.platform)}
                  />
                )}
              </AnimatedCard>
            ))}
          </div>
        )}
      </div>
    </PageTransition>
  );
}

/* ------------------------------------------------------------------ */
/*  WhatsApp Card (reuses QRConnector)                                 */
/* ------------------------------------------------------------------ */

function WhatsAppCard({ card }: { card: PlatformCardDef }) {
  return (
    <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
      {/* Header */}
      <div className="flex items-center gap-3 mb-5">
        <div className={`p-2.5 rounded-xl ${card.iconBg}`}>
          <span className={card.colorClass}>{card.icon}</span>
        </div>
        <div className="flex-1">
          <h3 className="text-base font-black text-campaign-text dark:text-foreground">
            {card.title}
          </h3>
          <p className="text-xs text-campaign-text-sec">{card.description}</p>
        </div>
      </div>

      {/* QR Connector */}
      <QRConnector />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Generic Platform Config Card                                       */
/* ------------------------------------------------------------------ */

interface PlatformConfigCardProps {
  card: PlatformCardDef;
  account?: PlatformAccount;
  platformFields: { key: string; label: string; sensitive: boolean }[];
  editConfig: Record<string, string>;
  showPassword: boolean;
  isSaving: boolean;
  isTesting: boolean;
  isDeleting: boolean;
  testResult?: { ok: boolean; message: string };
  onFieldChange: (key: string, value: string) => void;
  onSave: () => void;
  onTest: () => void;
  onDelete: () => void;
  onTogglePassword: () => void;
}

function PlatformConfigCard({
  card,
  account,
  platformFields,
  editConfig,
  showPassword,
  isSaving,
  isTesting,
  isDeleting,
  testResult,
  onFieldChange,
  onSave,
  onTest,
  onDelete,
  onTogglePassword,
}: PlatformConfigCardProps) {
  const isConnected = account?.status === "connected";

  return (
    <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
      {/* Header */}
      <div className="flex items-center gap-3 mb-5">
        <div className={`p-2.5 rounded-xl ${card.iconBg}`}>
          <span className={card.colorClass}>{card.icon}</span>
        </div>
        <div className="flex-1">
          <h3 className="text-base font-black text-campaign-text dark:text-foreground">
            {card.title}
          </h3>
          <p className="text-xs text-campaign-text-sec">{card.description}</p>
        </div>
        {/* Status badge */}
        <div
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider border ${
            isConnected
              ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30"
              : "bg-gray-50 dark:bg-gray-500/10 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-500/30"
          }`}
        >
          {isConnected ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
          {isConnected ? "Conectado" : "Sin configurar"}
        </div>
      </div>

      {/* Note */}
      {card.note && (
        <div className="flex items-start gap-2 mb-4 p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20">
          <Info size={14} className="text-amber-500 mt-0.5 shrink-0" />
          <p className="text-[11px] text-amber-700 dark:text-amber-300">{card.note}</p>
        </div>
      )}

      {/* Fields */}
      <div className="space-y-3 mb-5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-campaign-text-sec/60">
            Credenciales
          </span>
          {platformFields.some((f) => f.sensitive) && (
            <button
              onClick={onTogglePassword}
              className="flex items-center gap-1 text-[10px] text-campaign-text-sec hover:text-campaign-text dark:hover:text-foreground transition-colors"
            >
              {showPassword ? <EyeOff size={12} /> : <Eye size={12} />}
              {showPassword ? "Ocultar" : "Mostrar"}
            </button>
          )}
        </div>

        {platformFields.map((field) => (
          <div key={field.key}>
            <label className="block text-xs font-medium text-campaign-text-sec mb-1">
              {field.label}
            </label>
            <input
              type={field.sensitive && !showPassword ? "password" : "text"}
              value={editConfig[field.key] || ""}
              onChange={(e) => onFieldChange(field.key, e.target.value)}
              placeholder={field.label}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-gray-50 dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground focus:outline-none focus:ring-2 focus:ring-campaign-primary/20 dark:focus:ring-cyan-500/30 focus:border-campaign-primary dark:focus:border-cyan-500 transition-all placeholder:text-campaign-text-sec/30 font-mono"
            />
          </div>
        ))}
      </div>

      {/* Test result */}
      {testResult && (
        <div
          className={`flex items-center gap-2 mb-4 p-3 rounded-xl border text-xs ${
            testResult.ok
              ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-300"
              : "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/20 text-red-700 dark:text-red-300"
          }`}
        >
          {testResult.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
          {testResult.message}
        </div>
      )}

      {/* Updated timestamp */}
      {account?.updated_at && (
        <p className="text-[10px] text-campaign-text-sec/50 mb-4">
          Actualizado: {new Date(account.updated_at).toLocaleString("es-CO")}
        </p>
      )}

      {/* Actions */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={onSave}
          disabled={isSaving}
          className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-campaign-primary to-campaign-dark dark:from-cyan-600 dark:to-blue-700 text-white font-black text-xs rounded-xl hover:shadow-lg hover:shadow-campaign-primary/20 transition-all disabled:opacity-50 active:scale-95"
        >
          {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          Guardar
        </button>

        <button
          onClick={onTest}
          disabled={isTesting || !isConnected}
          className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-campaign-text dark:text-foreground font-bold text-xs rounded-xl hover:shadow-md transition-all disabled:opacity-50 active:scale-95"
        >
          {isTesting ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
          Probar Conexion
        </button>

        {isConnected && (
          <button
            onClick={onDelete}
            disabled={isDeleting}
            className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-[#0f1729] border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 font-bold text-xs rounded-xl hover:bg-red-50 dark:hover:bg-red-500/10 transition-all disabled:opacity-50 active:scale-95"
          >
            {isDeleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            Desconectar
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Telegram Card (guided setup flow)                                  */
/* ------------------------------------------------------------------ */

interface TelegramCardProps {
  card: PlatformCardDef;
  account?: PlatformAccount;
  editConfig: Record<string, string>;
  showPassword: boolean;
  isSaving: boolean;
  isTesting: boolean;
  isDeleting: boolean;
  testResult?: { ok: boolean; message: string };
  onFieldChange: (key: string, value: string) => void;
  onSave: () => void;
  onTest: () => void;
  onDelete: () => void;
  onTogglePassword: () => void;
}

function TelegramCard({
  card,
  account,
  editConfig,
  showPassword,
  isSaving,
  isTesting,
  isDeleting,
  testResult,
  onFieldChange,
  onSave,
  onTest,
  onDelete,
  onTogglePassword,
}: TelegramCardProps) {
  const isConnected = account?.status === "connected";
  const [step, setStep] = useState(isConnected ? 3 : 1);

  // Auto-advance step based on filled fields
  const hasToken = Boolean(editConfig.bot_token && !editConfig.bot_token.startsWith("****"));
  const hasChatId = Boolean(editConfig.alert_chat_id);
  const hasExistingToken = Boolean(editConfig.bot_token);

  return (
    <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
      {/* Header */}
      <div className="flex items-center gap-3 mb-5">
        <div className={`p-2.5 rounded-xl ${card.iconBg}`}>
          <span className={card.colorClass}>{card.icon}</span>
        </div>
        <div className="flex-1">
          <h3 className="text-base font-black text-campaign-text dark:text-foreground">
            {card.title}
          </h3>
          <p className="text-xs text-campaign-text-sec">
            Alertas en tiempo real + chat inteligente con IA
          </p>
        </div>
        <div
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider border ${
            isConnected
              ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30"
              : "bg-gray-50 dark:bg-gray-500/10 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-500/30"
          }`}
        >
          {isConnected ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
          {isConnected ? "Conectado" : "Sin configurar"}
        </div>
      </div>

      {/* Connected state: show summary */}
      {isConnected && testResult?.ok ? (
        <div className="space-y-4">
          <div className="flex items-center gap-3 p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20">
            <CheckCircle2 size={20} className="text-emerald-500" />
            <div>
              <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                {testResult.message}
              </p>
              <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-0.5">
                Las alertas se envian automaticamente. Escribe al bot para chatear con la IA.
              </p>
            </div>
          </div>

          {account?.updated_at && (
            <p className="text-[10px] text-campaign-text-sec/50">
              Conectado: {new Date(account.updated_at).toLocaleString("es-CO")}
            </p>
          )}

          <div className="flex items-center gap-2">
            <button
              onClick={onTest}
              disabled={isTesting}
              className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-campaign-text dark:text-foreground font-bold text-xs rounded-xl hover:shadow-md transition-all disabled:opacity-50 active:scale-95"
            >
              {isTesting ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
              Verificar
            </button>
            <button
              onClick={onDelete}
              disabled={isDeleting}
              className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-[#0f1729] border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 font-bold text-xs rounded-xl hover:bg-red-50 dark:hover:bg-red-500/10 transition-all disabled:opacity-50 active:scale-95"
            >
              {isDeleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
              Desconectar
            </button>
          </div>
        </div>
      ) : (
        /* Setup flow */
        <div className="space-y-4">
          {/* Step indicators */}
          <div className="flex items-center gap-2">
            {[1, 2, 3].map((s) => (
              <div key={s} className="flex items-center gap-2">
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black transition-all ${
                    step === s
                      ? "bg-[#0088CC] text-white shadow-lg shadow-[#0088CC]/30"
                      : step > s || (s <= 2 && isConnected)
                      ? "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                      : "bg-gray-100 dark:bg-gray-700 text-gray-400"
                  }`}
                >
                  {(step > s || (s <= 2 && isConnected)) ? <CheckCircle2 size={14} /> : s}
                </div>
                {s < 3 && (
                  <div className={`w-8 h-0.5 rounded ${step > s ? "bg-emerald-300 dark:bg-emerald-500/50" : "bg-gray-200 dark:bg-gray-700"}`} />
                )}
              </div>
            ))}
          </div>

          {/* Step 1: Create bot */}
          {step === 1 && !isConnected && (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-[#0088CC]/5 dark:bg-[#0088CC]/10 border border-[#0088CC]/20">
                <p className="text-sm font-bold text-campaign-text dark:text-foreground mb-2">
                  Paso 1: Crear tu bot en Telegram
                </p>
                <ol className="text-xs text-campaign-text-sec space-y-2 ml-4 list-decimal">
                  <li>
                    Abre{" "}
                    <a
                      href="https://t.me/BotFather"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#0088CC] font-bold hover:underline"
                    >
                      @BotFather en Telegram
                    </a>
                  </li>
                  <li>Envia el comando <code className="bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded text-[11px]">/newbot</code></li>
                  <li>Elige un nombre (ej: <b>MiCampana Bot</b>)</li>
                  <li>Elige un username (ej: <b>micampana_bot</b>)</li>
                  <li>BotFather te dara un <b>token</b> — copialo</li>
                </ol>
              </div>

              <a
                href="https://t.me/BotFather"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 w-full px-4 py-3 bg-[#0088CC] text-white font-black text-sm rounded-xl hover:bg-[#006DA3] transition-all active:scale-95"
              >
                <Send size={16} />
                Abrir BotFather en Telegram
              </a>

              <button
                onClick={() => setStep(2)}
                className="flex items-center justify-center gap-2 w-full px-4 py-2.5 bg-white dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-campaign-text dark:text-foreground font-bold text-xs rounded-xl hover:shadow-md transition-all active:scale-95"
              >
                Ya tengo el token — Continuar
              </button>
            </div>
          )}

          {/* Step 2: Enter credentials */}
          {(step === 2 || (step === 1 && isConnected)) && (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-[#0088CC]/5 dark:bg-[#0088CC]/10 border border-[#0088CC]/20">
                <p className="text-sm font-bold text-campaign-text dark:text-foreground mb-2">
                  Paso 2: Pega tu token y Chat ID
                </p>
                <p className="text-xs text-campaign-text-sec">
                  El <b>Chat ID</b> es donde recibiras las alertas. Para obtenerlo,
                  envia cualquier mensaje a{" "}
                  <a
                    href="https://t.me/userinfobot"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#0088CC] font-bold hover:underline"
                  >
                    @userinfobot
                  </a>{" "}
                  en Telegram.
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-campaign-text-sec">Bot Token</label>
                  <button
                    onClick={onTogglePassword}
                    className="flex items-center gap-1 text-[10px] text-campaign-text-sec hover:text-campaign-text dark:hover:text-foreground transition-colors"
                  >
                    {showPassword ? <EyeOff size={12} /> : <Eye size={12} />}
                    {showPassword ? "Ocultar" : "Mostrar"}
                  </button>
                </div>
                <input
                  type={showPassword ? "text" : "password"}
                  value={editConfig.bot_token || ""}
                  onChange={(e) => onFieldChange("bot_token", e.target.value)}
                  placeholder="7123456789:AAH..."
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-gray-50 dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground focus:outline-none focus:ring-2 focus:ring-[#0088CC]/20 focus:border-[#0088CC] transition-all placeholder:text-campaign-text-sec/30 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-campaign-text-sec mb-1">
                  Alert Chat ID
                </label>
                <input
                  type="text"
                  value={editConfig.alert_chat_id || ""}
                  onChange={(e) => onFieldChange("alert_chat_id", e.target.value)}
                  placeholder="123456789"
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-gray-50 dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground focus:outline-none focus:ring-2 focus:ring-[#0088CC]/20 focus:border-[#0088CC] transition-all placeholder:text-campaign-text-sec/30 font-mono"
                />
              </div>

              <div className="flex items-center gap-2 text-[10px] text-campaign-text-sec">
                <a
                  href="https://t.me/userinfobot"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#0088CC] font-bold hover:underline"
                >
                  Obtener mi Chat ID
                </a>
                <span>|</span>
                <a
                  href="https://t.me/BotFather"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#0088CC] font-bold hover:underline"
                >
                  Crear bot nuevo
                </a>
              </div>

              {/* Test result */}
              {testResult && (
                <div
                  className={`flex items-center gap-2 p-3 rounded-xl border text-xs ${
                    testResult.ok
                      ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                      : "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/20 text-red-700 dark:text-red-300"
                  }`}
                >
                  {testResult.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                  {testResult.message}
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  onClick={async () => {
                    await onSave();
                    setStep(3);
                  }}
                  disabled={isSaving || !hasExistingToken}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-r from-[#0088CC] to-[#006DA3] text-white font-black text-xs rounded-xl hover:shadow-lg hover:shadow-[#0088CC]/20 transition-all disabled:opacity-50 active:scale-95"
                >
                  {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} />}
                  Conectar Bot
                </button>

                {!isConnected && (
                  <button
                    onClick={() => setStep(1)}
                    className="px-4 py-2.5 bg-white dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-campaign-text-sec font-bold text-xs rounded-xl hover:shadow-md transition-all active:scale-95"
                  >
                    Atras
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Step 3: Connected! */}
          {step === 3 && isConnected && (
            <div className="space-y-3">
              <div className="flex items-center gap-3 p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20">
                <CheckCircle2 size={20} className="text-emerald-500 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                    Bot conectado exitosamente
                  </p>
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-0.5">
                    El webhook se configuro automaticamente. Las alertas criticas llegaran al instante.
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054]">
                <p className="text-xs font-bold text-campaign-text dark:text-foreground mb-2">
                  Que puedes hacer ahora:
                </p>
                <ul className="text-xs text-campaign-text-sec space-y-1.5">
                  <li className="flex items-start gap-2">
                    <span className="text-[#0088CC]">•</span>
                    <span>Recibir alertas criticas de noticias, legal, fiscal y crisis en tiempo real</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-[#0088CC]">•</span>
                    <span>Enviar <b>/start</b> al bot para activar notificaciones</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-[#0088CC]">•</span>
                    <span>Escribir cualquier mensaje al bot para chatear con la IA del sistema</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-[#0088CC]">•</span>
                    <span>Recibir el briefing diario automaticamente</span>
                  </li>
                </ul>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={onTest}
                  disabled={isTesting}
                  className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-campaign-text dark:text-foreground font-bold text-xs rounded-xl hover:shadow-md transition-all disabled:opacity-50 active:scale-95"
                >
                  {isTesting ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
                  Verificar Conexion
                </button>
                <button
                  onClick={() => setStep(2)}
                  className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-campaign-text-sec font-bold text-xs rounded-xl hover:shadow-md transition-all active:scale-95"
                >
                  <Save size={14} />
                  Editar Credenciales
                </button>
                <button
                  onClick={onDelete}
                  disabled={isDeleting}
                  className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-[#0f1729] border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 font-bold text-xs rounded-xl hover:bg-red-50 dark:hover:bg-red-500/10 transition-all disabled:opacity-50 active:scale-95"
                >
                  {isDeleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                  Desconectar
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
