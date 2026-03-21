"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Lock, Mail, Loader2, Info, Eye, EyeOff } from "lucide-react";
import Image from "next/image";
import { VantaBackground } from "@/components/vanta/VantaBackground";
import { loginSchema } from "@/lib/validations";
import { toast } from "sonner";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const validation = loginSchema.safeParse({ email, password });
    if (!validation.success) {
      const msg = validation.error.issues[0]?.message || "Datos invalidos";
      setError(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);

    const res = await signIn("credentials", {
      redirect: false,
      email,
      password,
    });

    if (res?.error) {
      setError("Credenciales invalidas. Por favor, intenta de nuevo.");
      setLoading(false);
    } else {
      router.push("/dashboard");
    }
  };

  return (
    <div className="min-h-screen bg-campaign-bg flex flex-col md:flex-row relative overflow-hidden font-sans">

      {/* Left Side (Form Area) */}
      <div className="w-full md:w-1/2 lg:w-5/12 flex flex-col justify-center px-8 sm:px-16 lg:px-24 bg-white/95 backdrop-blur-3xl z-30 shadow-2xl min-h-screen relative">
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-campaign-primary to-campaign-red"></div>

        <div className="w-full max-w-sm mx-auto">
          {/* Logo */}
          <div className="mb-10 group cursor-pointer inline-block">
             <div className="w-16 h-16 bg-gradient-to-br from-campaign-primary to-campaign-dark rounded-2xl flex items-center justify-center shadow-lg shadow-campaign-primary/30 group-hover:scale-105 transition-transform duration-300 relative overflow-hidden">
                <Image src="/logo.jpg" alt="Logo Paloma Valencia" fill className="object-cover" />
                <span className="font-black text-2xl text-white tracking-tighter">PV</span>
                <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity"></div>
             </div>
          </div>

          <h1 className="text-3xl lg:text-4xl font-black text-campaign-text tracking-tight mb-2">Panel Estrategico</h1>
          <p className="text-campaign-text-sec text-sm font-medium mb-8">
            Ingresa tus credenciales para acceder al directorio electoral de la campana.
          </p>

          <form onSubmit={handleSubmit} className="space-y-6">
            {error && (
              <div className="p-4 bg-campaign-red/10 border border-campaign-red/20 rounded-xl text-campaign-red text-sm font-bold flex items-start animate-fade-in-up">
                 <Info size={16} className="mr-2 mt-0.5" />
                 {error}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-campaign-text uppercase tracking-wider pl-1">Correo Institucional</label>
              <div className="relative group">
                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none group-focus-within:text-campaign-primary text-gray-400 transition-colors">
                  <Mail size={18} strokeWidth={2.5} />
                </div>
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="block w-full pl-11 pr-4 py-3.5 border border-gray-200 rounded-xl focus:ring-4 focus:ring-campaign-primary/10 focus:border-campaign-primary transition-all text-sm outline-none bg-gray-50/50 hover:bg-white text-campaign-text font-semibold shadow-sm"
                  placeholder="usuario@palomavalencia.com"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between items-end pl-1">
                <label className="block text-xs font-bold text-campaign-text uppercase tracking-wider">Contrasena</label>
                <a href="#" className="text-xs font-bold text-campaign-primary hover:text-campaign-dark transition-colors">Olvidaste tu clave?</a>
              </div>
              <div className="relative group">
                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none group-focus-within:text-campaign-primary text-gray-400 transition-colors">
                  <Lock size={18} strokeWidth={2.5} />
                </div>
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="block w-full pl-11 pr-11 py-3.5 border border-gray-200 rounded-xl focus:ring-4 focus:ring-campaign-primary/10 focus:border-campaign-primary transition-all text-sm outline-none bg-gray-50/50 hover:bg-white text-campaign-text font-semibold shadow-sm"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute inset-y-0 right-0 pr-4 flex items-center text-gray-400 hover:text-campaign-primary transition-colors"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex justify-center items-center py-4 px-4 rounded-xl shadow-[0_8px_30px_rgb(31,63,120,0.2)] text-sm font-black text-white bg-campaign-primary hover:bg-campaign-dark hover:-translate-y-0.5 hover:shadow-[0_12px_40px_rgb(31,63,120,0.3)] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-campaign-primary transition-all duration-300 disabled:opacity-70 disabled:hover:translate-y-0 disabled:cursor-not-allowed group"
            >
              {loading ? (
                <Loader2 className="animate-spin mr-2" size={20} />
              ) : (
                <>
                  Iniciar Sesion
                  <span className="ml-2 group-hover:translate-x-1.5 transition-transform">&rarr;</span>
                </>
              )}
            </button>
          </form>

          <div className="mt-12 text-center text-[11px] font-bold text-gray-400 uppercase tracking-widest leading-relaxed">
             Sistema de uso exclusivo para la mesa estrategica. <br className="hidden lg:block"/> Toda la actividad es monitoreada y auditada.
          </div>
        </div>
      </div>

      {/* Right Side (Vanta.js Animated Visual Area) */}
      <div className="hidden md:flex md:w-1/2 lg:w-7/12 relative bg-campaign-dark items-center justify-center overflow-hidden">

        {/* Campaign background image */}
        <Image
            src="/fondo-campana.jpg"
            alt="Campana Presidencial"
            fill
            className="object-cover opacity-30 mix-blend-overlay"
            priority
        />

        {/* Vanta.js animated background */}
        <VantaBackground className="absolute inset-0 z-[1]" />

        {/* Subtle dark overlay for text readability */}
        <div className="absolute inset-0 bg-black/15 z-10"></div>

        {/* Text overlay content */}
        <div className="relative z-20 flex flex-col items-center justify-center p-12 text-center">
             <div className="w-24 h-24 border-4 border-white/20 rounded-full flex items-center justify-center mb-8 bg-white/5 backdrop-blur-md shadow-2xl">
                <span className="font-black text-3xl text-white tracking-widest opacity-80">2026</span>
             </div>
             <h2 className="text-4xl lg:text-5xl font-black text-white tracking-tighter leading-tight drop-shadow-xl">
               Construyendo <br className="hidden lg:block"/> un pais de firmeza.
             </h2>
             <p className="mt-6 text-lg text-campaign-bg/80 font-medium max-w-lg drop-shadow-md">
               Plataforma analitica y operativa para el seguimiento del territorio, lideres y estructura base de la campana.
             </p>

             <div className="mt-12 glass-panel px-6 py-4 rounded-2xl flex items-center space-x-4 border border-white/10 bg-white/5 backdrop-blur-xl">
                <div className="w-2 h-2 rounded-full bg-campaign-yellow shadow-[0_0_10px_#F2C94C] animate-pulse"></div>
                <p className="text-sm font-bold text-white uppercase tracking-widest">Conexion Segura Activada</p>
             </div>
        </div>
      </div>

    </div>
  );
}
