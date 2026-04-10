# Migración a iOS con Capacitor — Guía de seguimiento

Este documento describe **lo que ya se hizo** y **lo que falta** para publicar PalomaOS en el App Store de iOS usando Capacitor como envoltorio nativo.

> **Plan completo:** ver `~/.claude/plans/generic-sprouting-mango.md`.

---

## ✅ Ya hecho (foundational)

1. **Helper centralizado de URLs de API**
   - `frontend/src/lib/apiBase.ts` — exporta `getApiBase()` y `apiUrl(path)`.
   - En el cliente lee `NEXT_PUBLIC_PALOMA_OS_URL`. En el servidor lee `PALOMA_OS_URL`. Fallback dev: `http://localhost:8000`.

2. **`frontend/next.config.ts` con build dual**
   - Modo normal (sin variable): `output: "standalone"` + rewrites — el dev/web sigue funcionando exactamente igual.
   - Modo Capacitor (`BUILD_TARGET=capacitor`): `output: "export"`, `trailingSlash: true`, `images.unoptimized: true`, `rewrites()` deshabilitado.

3. **`frontend/.env.example`** — documentada `NEXT_PUBLIC_PALOMA_OS_URL`.

4. **Las 10 URLs `localhost` hardcodeadas reemplazadas** (usan `getApiBase()` / `apiUrl()`):
   - `frontend/src/lib/accountActions.ts`
   - `frontend/src/lib/whatsappActions.ts` (9 ocurrencias)
   - `frontend/src/app/api/whatsapp/polls/route.ts`
   - `frontend/src/app/api/connections/status/route.ts`
   - `frontend/src/components/salud/examenes/ExamMassUploadModal.tsx`
   - `frontend/src/app/politico/page.tsx`
   - `frontend/src/app/salud/asistente/page.tsx`
   - `frontend/src/app/salud/citas/page.tsx`
   - `frontend/src/app/salud/medicamentos/page.tsx`
   - **No tocado:** `frontend/src/lib/evolutionClient.ts` apunta a `localhost:8080` (Baileys, no PalomaOS) y solo corre del lado servidor — se reemplazará cuando el flujo de WhatsApp se mueva 100% al backend.

5. **`frontend/capacitor.config.ts`** creado con `appId="com.tudominio.palomaos"` y `webDir="out"`. **El `appId` debe cambiarse** al dominio invertido real antes de publicar.

6. **Scripts en `package.json`:**
   - `npm run build:capacitor` → genera `frontend/out/` listo para Capacitor.
   - `npm run cap:sync` → build + `cap sync` (necesita `@capacitor/cli` instalado).

---

## ✅ Recién hecho — Migración mecánica de fetches

**27 archivos / 63 fetches relativos `fetch('/api/...')` migrados a `apiUrl()`.** Verificado con grep — quedan **0** ocurrencias en `frontend/src`. Lista completa:

- `frontend/src/hooks/useAgents.ts`
- `frontend/src/hooks/useOrchestratorStream.ts`
- `frontend/src/hooks/useMonitorAlerts.ts`
- `frontend/src/hooks/useMemory.ts`
- `frontend/src/app/alertas/page.tsx`
- `frontend/src/app/contenido/page.tsx`
- `frontend/src/app/agentes-juridicos/page.tsx`
- `frontend/src/app/agentes-control/dashboard/page.tsx`
- `frontend/src/app/paloma-os/neural-center/NeuralCenterContent.tsx`
- `frontend/src/app/whatsapp/monitoreo/page.tsx`
- `frontend/src/app/whatsapp/encuestas/page.tsx`
- `frontend/src/app/whatsapp/chatbot/page.tsx`
- `frontend/src/app/seguridad/tickets/page.tsx`
- `frontend/src/app/seguridad/tickets/[id]/page.tsx`
- `frontend/src/app/video-strategy/page.tsx` (12 fetches)
- `frontend/src/components/actores/ProfileCard.tsx`
- `frontend/src/components/actores/ActoresDirectory.tsx`
- `frontend/src/components/FloatingActionMenu.tsx`
- `frontend/src/components/dashboard/RecordModal.tsx`
- `frontend/src/components/tickets/BugReportButton.tsx`
- `frontend/src/components/settings/ApiConnections.tsx` (5 fetches)
- `frontend/src/components/settings/McpServers.tsx` (6 fetches)
- `frontend/src/components/neural-center/SchedulerStatus.tsx`
- `frontend/src/components/neural-center/MonitorPipeline.tsx`
- `frontend/src/components/neural-center/ActivityDetail.tsx`
- `frontend/src/components/layout/Topbar.tsx`
- `frontend/src/components/monitor/AlertBadge.tsx`

Patrón aplicado:

```ts
// Antes
const res = await fetch("/api/agents");

// Después
import { apiUrl } from "@/lib/apiBase";
const res = await fetch(apiUrl("/api/agents"));
```

> **Nota sobre EventSource (SSE):** los `EventSource` ya usan `getSSEBaseUrl()` desde `frontend/src/lib/sseUrl.ts`, que respeta `NEXT_PUBLIC_PALOMA_OS_URL`. No requirieron cambios.

---

## ⛔ Lo que falta (bloqueadores reales antes de poder generar el IPA)

### 1. Migrar / eliminar las 12 API routes propias de Next.js

Estas viven en `frontend/src/app/api/**` y NO son rewrites — son handlers reales. En `output: "export"` no se compilan. Hay dos caminos por archivo:

- **Mover lógica al backend FastAPI** (PalomaOS) y borrar el handler.
- **Convertirla a llamada client-side directa** al backend.

Casos especiales:

- `frontend/src/app/api/auth/[...nextauth]/route.ts` → **NextAuth no funciona en export estático.** Hay que reemplazar la auth por uno de:
  - JWT propio contra `POST /api/auth/login` en FastAPI + almacenar token en `Capacitor Preferences`.
  - Clerk (`@clerk/nextjs` no, pero `@clerk/clerk-react` sí).
  - Auth0 SPA SDK.
  - **Esta es la decisión técnica más impactante.**

### 2. Eliminar / reemplazar `frontend/src/middleware.ts`

Middleware no corre en `output: "export"`. Lo que haga (probablemente protección de rutas según sesión) debe convertirse en guards client-side dentro de cada página/layout.

### 3. CORS en el backend FastAPI

El WebView de Capacitor en iOS hace requests con origin `capacitor://localhost`. El backend PalomaOS debe permitir ese origen explícitamente:

```python
# en main.py de FastAPI
from fastapi.middleware.cors import CORSMiddleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://app.tudominio.com",
        "capacitor://localhost",   # iOS WebView
        "ionic://localhost",
        "http://localhost",
        "http://localhost:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
```

### 4. Instalar Capacitor

```bash
cd frontend
npm install --save @capacitor/core
npm install --save-dev @capacitor/cli cross-env
npm install --save @capacitor/ios @capacitor/android
```

### 5. Build pipeline para iOS sin Mac

`npx cap add ios` requiere macOS. Opciones:

- **Codemagic** — free tier 500 min/mes de macOS, integración nativa con Capacitor.
- **GitHub Actions** con runner `macos-latest` (gratis para repos públicos).
- **Ionic Appflow** (pago).
- **MacInCloud** (~$30/mes).

Habrá que crear `codemagic.yaml` o `.github/workflows/ios-build.yml`.

### 6. Cuenta Apple Developer + assets

- **$99 USD/año.**
- Ícono 1024×1024 PNG sin transparencia.
- Splash screen.
- Capturas para iPhone 6.7" y 5.5" mínimo.
- **Política de privacidad pública** (obligatoria — la app maneja datos de salud y WhatsApp).
- Permisos en `Info.plist`: `NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`, etc.

### 7. Riesgo de revisión Apple — Guideline 4.2

Apple puede rechazar apps que son "solo un sitio web envuelto". Para sobrevivir:

- Añadir features nativas reales: notificaciones push (`@capacitor/push-notifications`), cámara (`@capacitor/camera`), biometría (`@capacitor-community/biometric`).
- Justificar en la review notes que la app aprovecha hardware del dispositivo.

---

## 🧪 Verificación end-to-end

1. **Build estático local:**
   ```bash
   cd frontend
   BUILD_TARGET=capacitor NEXT_PUBLIC_PALOMA_OS_URL=https://api.tudominio.com npm run build
   npx serve out
   ```
   Abrir `http://localhost:3000`, navegar todas las pantallas, verificar en DevTools (Network) que **ningún request va a `/api/...` relativo ni a `localhost`**.

2. **Capacitor preview en navegador:** `npx cap serve`.

3. **Build IPA en Codemagic** → debe producir `.ipa` firmado.

4. **TestFlight** → probar en iPhone real antes de enviar a revisión.

5. **App Store Review** → 24–72h típico.

---

## 🗂 Archivos clave

| Archivo | Estado |
|---|---|
| [frontend/src/lib/apiBase.ts](frontend/src/lib/apiBase.ts) | ✅ Nuevo |
| [frontend/next.config.ts](frontend/next.config.ts) | ✅ Modo dual |
| [frontend/.env.example](frontend/.env.example) | ✅ Documentado |
| [frontend/capacitor.config.ts](frontend/capacitor.config.ts) | ✅ Nuevo (placeholder appId) |
| [frontend/package.json](frontend/package.json) | ✅ Scripts añadidos |
| 27 archivos con `fetch('/api/...')` | ✅ Migrados a `apiUrl()` |
| [frontend/src/middleware.ts](frontend/src/middleware.ts) | ⛔ Pendiente |
| `frontend/src/app/api/**` (12 routes) | ⛔ Pendiente |
| Backend FastAPI CORS | ⛔ Pendiente |
| `codemagic.yaml` | ⛔ Pendiente |
