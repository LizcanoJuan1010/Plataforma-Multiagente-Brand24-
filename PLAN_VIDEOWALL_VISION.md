# PLAN — Módulo de Visión Computacional + Video Wall (PalomaOS)

> Estado: **PROPUESTA / PLAN** (no se ha tocado código de la app).
> Fecha: 2026-06-15. Autor: análisis técnico sobre el repo actual.
> Objetivo: agregar un módulo nuevo que conecta a cámaras IP (RTSP/ONVIF) mediante
> un formulario (IP, Provider, Credenciales, Canal), las analiza con un modelo de
> visión en una **GPU en la nube**, y las visualiza en un **Video Wall** con
> anotaciones en vivo — todo acorde a la estética y arquitectura existentes.

---

## 0. Decisiones ya tomadas (input del usuario)

| Decisión | Valor | Implicación |
|---|---|---|
| **Escala** | 1–8 cámaras simultáneas | Una sola GPU media (L4 / A10 / 4090) sobra. Sin cluster. |
| **Topología** | Cámaras remotas + GPU en la nube | **Punto crítico:** la GPU debe alcanzar el RTSP detrás de NAT → túnel WireGuard/Tailscale. Sin puertos abiertos. |
| **Latencia** | Monitoreo (HLS ~5–10 s) | Transporte vía HLS. Más simple y robusto. Overlay alineado por timestamp. |
| **Análisis** | Detección (personas/vehículos) + Eventos/reglas + Reconocimiento (placas/rostros) | Reconocimiento facial = mayor complejidad técnica **y legal** (datos biométricos, Ley 1581). Va en fase aparte con visto bueno legal. |

---

## 1. Veredicto de viabilidad

**Viable.** La plataforma aporta ~70–80% del trabajo "de fontanería" gratis:

- Patrón de módulo backend (`features/<mod>/{router,service,schemas,indexes}.py`) → replicable tal cual.
- **MongoDB** (motor, cliente por event-loop) con `ensure_indexes` idempotente.
- **SSE + event_bus** thread-safe (`event_bus.py`, `core/sse.py`) → exactamente lo que se necesita para empujar detecciones/eventos al navegador en vivo.
- **Background workers** supervisados con auto-restart (`workers/background.py`).
- **Alertas** ya existentes (WhatsApp war room, Telegram, email) → eventos críticos reutilizan estos canales.
- **Redis** ya desplegado (bus opcional).
- **Frontend** Next.js 16 + Tailwind 4 + framer-motion + `MainLayout` + `Sidebar` (NAV_CONFIG) + `Card` + patrón de form multi-step (`AllergyForm`) + wrapper `apiFetch` + hooks SSE (`useSSE`, `useFiscalStream`).

El 20% genuinamente nuevo (y donde vive el costo/riesgo):
1. **Transporte de video al navegador** (RTSP no es reproducible en browser) → media server.
2. **Procesamiento GPU de streams** → servicio nuevo en host con GPU.
3. **Red remota→nube** → túnel.
4. **Reconocimiento placas/rostros** → pipeline especializado + carga legal.

---

## 2. Arquitectura general

```
┌───────────────── SITIO (red privada, detrás de NAT) ─────────────────┐
│  Cámaras IP (RTSP/ONVIF)                                              │
│        │ substream (~512 kbps) / mainstream on-demand                 │
│        ▼                                                              │
│  Gateway Tailscale/WireGuard (router, mini-PC, o el propio NVR)       │
│   - dial-out al cloud (sin puertos abiertos)                          │
│   - advertise-routes de la subred de cámaras                          │
└───────────────────────────────┬──────────────────────────────────────┘
                                 │  túnel cifrado (WireGuard)
┌───────────────── HOST GPU EN LA NUBE (nuevo) ─────────────────────────┐
│  MediaMTX        ── pull RTSP (1× por cámara sobre túnel) ──┐          │
│   - sirve HLS al navegador (media.pipe-ia.com)             │          │
│   - restream local (rtsp://localhost) para inferencia ─────┘          │
│  cv-inference (CUDA)                                                   │
│   - lee restream local → decode (NVDEC) → muestrea 2–5 fps             │
│   - YOLO/RT-DETR (detección) + ByteTrack (tracking)                    │
│   - motor de reglas (zonas/líneas/aforo/merodeo)                       │
│   - [Fase 2] LPR (placas) + InsightFace (rostros) vs watchlist         │
│   - POST eventos/detecciones → PalomaOS (HTTPS firmado)               │
│   - expone /probe (ONVIF discover + snapshot) y /health               │
│  Caddy/nginx (TLS para HLS + /probe)                                   │
└───────────────────────────────┬──────────────────────────────────────┘
                  HTTPS callback  │ (Bearer API key)
┌───────────────── PALOMA OS (VPS existente) ───────────────────────────┐
│  features/camera_vision/                                               │
│   - CRUD cámaras/zonas/watchlist (Mongo)                               │
│   - /api/camera/ingest  (recibe eventos del GPU service)               │
│   - event_bus → SSE  /api/camera/events/stream                        │
│   - eventos críticos → alert_dispatcher (WhatsApp/Telegram)           │
│   - worker liviano: health + reconciliación de config con GPU service  │
└───────────────────────────────┬──────────────────────────────────────┘
                                 │ REST + SSE (apiFetch)
┌───────────────── FRONTEND Next.js ────────────────────────────────────┐
│  /video-wall  → grid <video> (HLS directo del media server)           │
│                 + <canvas> overlay de cajas (metadatos por SSE)        │
│  Modal "Conectar cámara" (multi-step) · Editor de zonas · Watchlist    │
│  · Feed de eventos                                                     │
└────────────────────────────────────────────────────────────────────────┘
```

**Principio clave:** el video pesado va **directo del media server al navegador** (subdominio propio con su TLS). Solo los **metadatos** (detecciones/eventos) pasan por PalomaOS → el backend del VPS (que va justo de RAM, 2–4 GB) no toca pixeles.

**Por qué un solo pull desde el sitio:** MediaMTX hace el único pull RTSP por cámara sobre el túnel; cv-inference consume el **restream local** de MediaMTX. Así el ancho de banda de subida del sitio se gasta una sola vez por cámara.

---

## 3. Topología de red (el punto #1 a resolver)

La GPU en la nube **no puede "entrar"** al RTSP de cámaras detrás de NAT. **No se abren puertos.**

**Recomendado — Tailscale (WireGuard) subnet router:**
1. Mini-box on-site (Raspberry Pi / mini-PC / el NVR si corre Tailscale) con `tailscale up --advertise-routes=<subred_camaras>`.
2. Aprobar la ruta en la consola Tailscale.
3. El host GPU se une al mismo tailnet → alcanza las IP de las cámaras por el túnel.
4. El sitio **inicia** la conexión (dial-out) → cero puertos abiertos, cero NAT que pelear.

**Alternativa (si no pueden correr gateway WG on-site):** MediaMTX on-site que **empuja** (egress SRT/RTSP-push) los streams al MediaMTX del cloud. Más piezas on-site pero mismo principio dial-out.

**Ancho de banda — verificar antes de comprometer:** 8 cámaras 1080p H.264 ≈ 16–32 Mbps de **subida sostenida** desde el sitio.
- **Mitigación:** usar el **substream** de la cámara (~512 kbps / 640px) para el muro HLS y para la detección de personas/vehículos. Traer el **mainstream solo on-demand** o para recortes de placas/rostros (que sí necesitan resolución).

**Operaciones que tocan la cámara (probe/ONVIF/snapshot)** deben ejecutarse **desde el host GPU** (que está en el túnel), **NO desde el backend del VPS** (que también está fuera del NAT y no puede alcanzar las cámaras). El endpoint `test-connection` del backend **reenvía** la petición al `/probe` del cv-inference.

---

## 4. Componente GPU — servicio `cv-inference` (host nuevo)

**Ubicación en el repo:** `services/cv-inference/` (no se despliega en el compose del VPS; vive en el host GPU vía `deploy/gpu/docker-compose.gpu.yml`).

**Stack sugerido:**
- Base: `nvidia/cuda:12.4-runtime` (o imagen Ultralytics/PyTorch CUDA).
- Ingesta/decode: PyAV o OpenCV con FFMPEG/NVDEC, leyendo el restream local de MediaMTX.
- Detección: **Ultralytics YOLO (v8/v11)** o **RT-DETR**, exportado a ONNX/TensorRT.
- Tracking: **ByteTrack / Norfair** → IDs estables (necesario para reglas: merodeo, cruce de línea, conteo).
- Reglas: zonas (polígonos) + líneas; eventos enter/exit/cross/dwell/count.
- [Fase 2] LPR: detector de placa + OCR (PaddleOCR / fast-plate-ocr) + validación formato placa colombiana.
- [Fase 2] Rostros: detector (SCRFD/RetinaFace) + embedding (ArcFace/InsightFace) + match coseno vs galería.
- Muestreo a **2–5 fps** (frame-skipping) → ahorra GPU drásticamente.
- Salida: `POST` eventos/detecciones a `PALOMA_OS_URL/api/camera/ingest` (HTTPS, `Authorization: Bearer <API_SECRET_KEY>`).
- Expone: `POST /probe` (ONVIF GetStreamUri + snapshot JPEG), `GET /health` (fps por cámara, GPU mem).
- Carga la lista de cámaras desde PalomaOS al arrancar + webhook de cambios (reconciliación).

**`deploy/gpu/docker-compose.gpu.yml` (host GPU):**
- `mediamtx` — pull RTSP (substream) por cámara; sirve HLS; restream local para inferencia.
- `cv-inference` — `runtime: nvidia`, `deploy.resources.reservations.devices` (GPU), lee de MediaMTX, postea a PalomaOS.
- `caddy` (o nginx) — TLS para `media.pipe-ia.com` (HLS) y `/probe`.
- `tailscale` — sidecar para el túnel (o instalado en el host).

---

## 5. Componente media — MediaMTX (HLS)

- Un **subdominio dedicado** (`media.pipe-ia.com`) con su propio TLS en el host GPU → el navegador hace fetch de HLS **directo**, sin pasar por el nginx del VPS (que es de 96 MB y no debe ver video).
- HLS estándar (latencia ~6 s). Opción LL-HLS para bajar a ~2–3 s si hace falta.
- Acceso al HLS protegido por token corto firmado por el backend (evita stream público).

**Sincronía overlay↔video:** con ~6 s de latencia HLS, los metadatos llegan por SSE **antes** que el frame. El frontend **buffea** las detecciones y las renderiza alineadas al `EXT-X-PROGRAM-DATE-TIME` / `video.currentTime` del HLS (offset configurable). MVP: offset fijo + lista de "detecciones recientes".

---

## 6. Backend PalomaOS — módulo `features/camera_vision/`

Mismo patrón que `features/salud/`. Archivos nuevos:

```
services/paloma-os/features/camera_vision/
  __init__.py
  router.py        # APIRouter: cámaras CRUD, test-connection, zonas, watchlist,
                   # eventos (list), SSE /events/stream, /ingest (callback GPU)
  service.py       # CameraService, ZoneService, WatchlistService, EventService
  schemas.py       # Pydantic: CameraCreate/Update, ZoneCreate, WatchlistItem, EventIn...
  indexes.py       # ensure_camera_indexes(db)  (mirror de salud/indexes.py)
  providers.py     # plantillas RTSP por marca (Hikvision/Dahua/Axis) + builder URL
  crypto.py        # encrypt/decrypt credenciales con ENCRYPTION_KEY (Fernet)
  events.py        # camera_event_subscribers + emit_camera_event (mirror event_bus)
  worker.py        # camera_supervisor_loop: health + reconciliación con cv-inference
```

**Integración en `app.py` (puntos exactos verificados):**
- Import del router junto al bloque de `include_router` (~líneas 528–534):
  ```python
  from features.camera_vision.router import router as camera_router
  app.include_router(camera_router, prefix="/api/camera", tags=["VideoWall"])
  ```
- En `lifespan` (startup, tras `ensure_indexes()` en línea 277, junto a las demás `ensure_*_indexes`):
  ```python
  from features.camera_vision.indexes import ensure_camera_indexes
  await ensure_camera_indexes(get_db())
  ```
- En `lifespan`, junto a los `bg_manager.start_worker(...)` (líneas 375–399):
  ```python
  from features.camera_vision.worker import camera_supervisor_loop
  bg_manager.start_worker("camera", camera_supervisor_loop)
  ```
- El SSE usa `StreamingSSE` de `core/sse.py` y el patrón de `event_bus.py`
  (`_safe_put` thread-safe). El endpoint **debe terminar en `/stream`**
  (`/api/camera/events/stream`) para caer en la regla nginx de SSE
  (`location ~ ^/api/.*(?:/stream|/events)`) con timeout 1 h y `proxy_buffering off`.
- Auth: el `app` ya aplica `dependencies=[Depends(verify_api_key)]` (línea 469).
  El callback del cv-inference manda `Bearer <API_SECRET_KEY>` (es tráfico externo,
  no IP interna). El módulo se restringe además a rol `Jefe_Campana` en el frontend
  y validando el rol vía token donde aplique.

**Config nuevo en `config.py`** (mismo estilo `os.getenv`):
```python
CV_INFERENCE_URL = os.getenv("CV_INFERENCE_URL", "")        # https del host GPU (/probe)
CV_MEDIA_BASE    = os.getenv("CV_MEDIA_BASE", "")           # https://media.pipe-ia.com
CV_INGEST_SECRET = os.getenv("CV_INGEST_SECRET", "")        # o reusar API_SECRET_KEY
CAMERA_CRED_KEY  = os.getenv("ENCRYPTION_KEY", "")          # cifrado credenciales
CAMERA_EVENTS_TTL_DAYS = int(os.getenv("CAMERA_EVENTS_TTL_DAYS", "30"))
```

**Dependencias backend nuevas (`requirements.txt`):** mínimas.
- `cryptography>=42` (cifrado de credenciales con Fernet). `httpx` ya está (para hablar con cv-inference). **No** se agrega torch/opencv/onvif al backend — todo eso vive en el host GPU.

---

## 7. Modelo de datos (MongoDB)

Colecciones nuevas (índices en `ensure_camera_indexes`, patrón de `salud/indexes.py`):

**`camera_sources`**
```jsonc
{ "_id", "name", "location", "provider",        // hikvision|dahua|axis|onvif|manual
  "host", "port", "channel", "stream_path",     // RTSP mainstream
  "substream_path",                              // RTSP substream (analítica/HLS)
  "credentials_enc",                             // Fernet(usuario:clave)
  "analytics": { "detect": ["person","vehicle"],
                 "rules_enabled": true,
                 "lpr_enabled": false, "face_enabled": false },
  "status": "online|offline|error", "last_seen",
  "created_by", "created_at", "updated_at" }
```
Índices: `host+channel` unique; `status`; `created_at desc`.

**`camera_zones`**
```jsonc
{ "_id", "camera_id", "name", "type": "polygon|line",
  "points": [[x,y],...],                          // normalizado 0..1
  "rule": "intrusion|linecross|dwell|count",
  "params": { "dwell_seconds": 10, "classes": ["person"] },
  "enabled": true }
```
Índices: `camera_id+enabled`.

**`camera_events`** (lo que se persiste; NO cada frame)
```jsonc
{ "_id", "camera_id", "type", "label", "severity": "info|warn|critical",
  "ts", "track_id", "snapshot_url", "meta": {...},
  "watchlist_hit": { "kind":"plate|face", "value", "score" } }   // opcional
```
Índices: `camera_id+ts desc`; `severity+ts desc`; **TTL** sobre `ts` (`CAMERA_EVENTS_TTL_DAYS`).

**`camera_watchlist`** (Fase 2)
```jsonc
{ "_id", "kind": "plate|face", "label",
  "plate_text",                                   // si kind=plate
  "face_embedding", "face_image_url",             // si kind=face (DATO SENSIBLE)
  "active", "created_by", "created_at",
  "legal_consent_ref" }                           // referencia a consentimiento
```
Índices: `kind+active`; `plate_text`.

**`camera_audit`** (cumplimiento): accesos al muro y cambios de config.
Índices: `ts desc`; `actor+ts`.

> Nota: ya existe `user_watchlists` (módulo Inteligencia) para entidades políticas;
> se usa **colección separada** `camera_watchlist` para no mezclar dominios.

---

## 8. Contrato de API (backend)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/camera/cameras` | Lista cámaras (sin credenciales). |
| POST | `/api/camera/cameras` | Registra cámara (cifra credenciales). |
| PATCH | `/api/camera/cameras/{id}` | Actualiza config/analítica. |
| DELETE | `/api/camera/cameras/{id}` | Elimina (soft). |
| POST | `/api/camera/cameras/probe` | **Test connection**: reenvía a `cv-inference /probe` → ONVIF discover + snapshot JPEG. |
| GET | `/api/camera/cameras/{id}/hls-token` | Token corto firmado para el HLS del media server. |
| GET/POST/DELETE | `/api/camera/cameras/{id}/zones` | CRUD de zonas/reglas. |
| GET/POST/DELETE | `/api/camera/watchlist` | CRUD watchlist (Fase 2, gate legal). |
| GET | `/api/camera/events?camera_id=&since=` | Histórico de eventos. |
| GET | `/api/camera/events/stream` | **SSE** de eventos/detecciones en vivo (event tipo `detection` y `event`). |
| POST | `/api/camera/ingest` | **Callback del cv-inference** (Bearer): detecciones + eventos → persiste, emite SSE, dispara alertas. |
| GET | `/api/camera/status` | Salud por cámara (online/fps) para el dashboard. |

**Flujo de un evento:** cv-inference detecta → `POST /api/camera/ingest` → `EventService` persiste en `camera_events` → `emit_camera_event()` (SSE a los suscriptores del muro) → si `severity ∈ {warn,critical}` → `alert_dispatcher` (WhatsApp/Telegram).

---

## 9. Frontend — módulo `/video-wall`

**Navegación (`Sidebar.tsx`, NAV_CONFIG ~línea 85):** nueva sección (sugerido `adminOnly: true`):
```ts
{
  id: "vigilancia",
  title: "VIGILANCIA",
  adminOnly: true,
  items: [
    { href: "/video-wall",            icon: Eye,    label: "Video Wall" },
    { href: "/video-wall/camaras",    icon: Video,  label: "Cámaras" },
    { href: "/video-wall/eventos",    icon: Radar,  label: "Eventos" },
    { href: "/video-wall/watchlist",  icon: Shield, label: "Watchlist" }, // Fase 2
  ],
}
```
(Íconos ya importados en `Sidebar.tsx`: `Eye`, `Video`, `Radar`, `Shield`.)

**Archivos nuevos:**
```
frontend/src/app/video-wall/
  layout.tsx                 # = MainLayout (copiar patrón de video-strategy/layout)
  page.tsx                   # Muro: grid de tiles
  camaras/page.tsx           # Gestión de cámaras + botón "Conectar"
  eventos/page.tsx           # Feed de eventos con miniaturas
  watchlist/page.tsx         # Fase 2
  [id]/page.tsx              # Detalle: una cámara grande + timeline

frontend/src/components/video-wall/
  CameraGrid.tsx
  CameraTile.tsx             # <video> HLS + <canvas> overlay + chip estado
  AnnotationOverlay.tsx      # dibuja bboxes sobre canvas, alineadas por ts
  ConnectCameraModal.tsx     # form multi-step (mirror AllergyForm)
  ZoneEditor.tsx             # canvas sobre snapshot para dibujar zonas/líneas
  EventFeed.tsx
  WatchlistManager.tsx       # Fase 2

frontend/src/hooks/useCameraStream.ts   # SSE (mirror useFiscalStream + useSSE)
frontend/src/lib/cameraApi.ts           # apiFetch tipado
frontend/src/types/camera.ts
```

**Reutilización directa:** `MainLayout`, `Card/CardHeader/CardContent` (`ui/card.tsx`), `apiFetch`/`apiUrl` (`lib/apiBase.ts`), `useSSE` (`hooks/useSSE.ts`), `useAuth` (gate por rol), `framer-motion` (modal/transiciones), `sonner` (toasts), íconos `lucide-react`.

**Estética (tokens verificados):** dark-first, `bg-campaign-bg dark:bg-[#080E1A]`, cards `bg-slate-900/50 border-slate-800 rounded-xl`, acento `campaign-primary #1F3F78`, amarillo `#F2C94C` para "en vivo", botón primario `bg-blue-600 hover:bg-blue-500`. Inputs: `bg-slate-950 border border-slate-700 rounded-lg ...`.

**Reproducción HLS:** agregar `hls.js` a `package.json` (Safari reproduce HLS nativo; Chrome/Firefox necesitan hls.js). `CameraTile` monta `<video>` + hls.js apuntando a `media.pipe-ia.com/<cam>/index.m3u8?token=...`.

**Form "Conectar cámara" (multi-step, espejo de `AllergyForm`):**
1. **Conexión:** host/IP, puerto, **Provider** (dropdown: Hikvision/Dahua/Axis/ONVIF/RTSP manual), canal, (auto-rellena `stream_path`/`substream_path` por marca).
2. **Credenciales:** usuario/clave → se cifran en backend.
3. **Análisis:** clases a detectar (personas/vehículos/…), toggles de reglas, LPR/rostros (Fase 2, con aviso legal).
- Botón **"Probar conexión"** → `POST /api/camera/cameras/probe` → muestra snapshot antes de guardar.

**Editor de zonas (`ZoneEditor`):** `<canvas>` sobre un snapshot de la cámara; dibujar polígonos/líneas; asignar regla ("alertar si entra persona", "contar cruces"). Alto valor, muy visual, totalmente factible con canvas nativo.

---

## 10. Seguridad y cumplimiento

- **Credenciales de cámara:** nunca en claro. Cifrado Fernet con `ENCRYPTION_KEY`; nunca se devuelven al frontend.
- **RTSP nunca público:** solo accesible por el túnel; HLS tras token firmado.
- **Rol:** módulo `adminOnly` (rol `Jefe_Campana`), igual que la sección ADMIN.
- **Auditoría:** `camera_audit` registra accesos al muro y cambios de config (encaja con el módulo de compliance existente).
- **Retención:** TTL en `camera_events`; los clips/snapshots ocupan disco rápido → política explícita.
- **⚠️ Reconocimiento facial = datos biométricos sensibles (Ley 1581 / habeas data, Colombia).** Requiere base de tratamiento + consentimiento explícito. **Recomendación: Fase 2 separada con visto bueno legal previo**, y registrar `legal_consent_ref` en cada item de watchlist facial. Placas (LPR) tiene menos carga pero igual conviene política de retención.

---

## 11. Plan por fases

### Fase 0 — Conectividad + snapshot (días, sin streaming continuo)
**Entrega:** túnel funcionando, módulo backend mínimo (registry + crypto + `/probe`),
form de conexión con "probar conexión" (snapshot), 1ª detección sobre un frame.
**Criterio de aceptación:** desde el frontend conecto una cámara real remota y veo un
snapshot anotado. **Valida el túnel y el ancho de banda antes de invertir en lo demás.**
*Puede correr incluso con detección en CPU para fotos sueltas.*

### Fase 1 — Muro HLS + detección + reglas
**Entrega:** MediaMTX (HLS) + `cv-inference` (detección continua + ByteTrack) +
overlay SSE alineado + **editor de zonas** + motor de reglas (intrusión/línea/aforo) →
**alertas a WhatsApp/Telegram existentes**. Muro multi-cámara responsivo.
**Criterio de aceptación:** muro en vivo de N cámaras con cajas; una intrusión en zona
dispara alerta real por los canales actuales.

### Fase 2 — Reconocimiento (placas → rostros)
**Entrega:** pipeline LPR + watchlist de placas + alertas de coincidencia; luego rostros
con **sign-off legal** y registro en compliance. Vista Watchlist en el front.
**Criterio de aceptación:** una placa en watchlist genera evento/alerta; rostros solo
tras aprobación legal documentada.

---

## 12. Esfuerzo, dependencias y costos

**Dependencias nuevas**
- Backend (`requirements.txt`): `cryptography` (Fernet). Nada de ML.
- Frontend (`package.json`): `hls.js`.
- Host GPU (imágenes Docker): `mediamtx`, `nvidia/cuda` + `ultralytics`/`onnxruntime-gpu`/`bytetrack`, `paddleocr`/`insightface` (Fase 2), `caddy`, `tailscale`.

**Infra**
- 1 GPU cloud (L4/A10/4090): on-demand ~US$0.4–0.8/h, reservada ~US$250–500/mes, spot (Vast.ai) menos. Suficiente para 1–8 cámaras + LPR + rostros a fps muestreado.
- 1 gateway on-site (mini-PC/RPi) para Tailscale: ~US$50–120 una vez.
- Redis/Mongo del VPS **sin cambios** (el video no pasa por ahí).

**Sin tocar (queda igual):** Mongo, Redis, baileys-bridge, el nginx del VPS (salvo nada;
las rutas nuevas caen en `/api/` y la regla SSE existentes).

---

## 13. Riesgos y mitigaciones

| Riesgo | Severidad | Mitigación |
|---|---|---|
| Ancho de banda de subida del sitio insuficiente | Alta | Substream para muro+analítica; mainstream on-demand. Medir en Fase 0. |
| Túnel/NAT no estable | Alta | Tailscale (dial-out, keepalive); validar en Fase 0 antes de todo. |
| Sincronía overlay↔HLS (~6 s) | Media | Alinear por PROGRAM-DATE-TIME / offset configurable; lista de detecciones recientes. |
| Backend del VPS sin reachability a cámaras | Media | Todo probe/ONVIF/snapshot vía `cv-inference` en el túnel, no desde el VPS. |
| Carga legal de rostros (Ley 1581) | Alta | Fase 2 con sign-off legal; consentimiento + `legal_consent_ref`; auditoría. |
| Falsos positivos en reglas | Media | Tracking (ByteTrack) + dwell mínimos + umbrales por zona; tuning iterativo. |
| Doble pull de stream (2× banda) | Media | MediaMTX único origen; cv-inference lee restream local. |
| Coste GPU 24/7 | Media | Empezar on-demand/spot; apagar fuera de horario si aplica. |

---

## 14. Decisiones abiertas (para confirmar antes de Fase 1)

1. **¿Un solo sitio o varios?** (define cuántos gateways Tailscale).
2. **GPU:** ¿on-demand/spot o reservada 24/7? ¿Proveedor (Vast.ai / Lambda / Paperspace)?
3. **Subdominio media:** ¿`media.pipe-ia.com` con TLS propio en el host GPU? (recomendado).
4. **Grabación/clips:** ¿guardar clips de eventos (disco) o solo snapshots? (impacto en almacenamiento).
5. **Rostros:** ¿hay base legal/consentimiento disponible? Si no, se difiere indefinido.

---

## 15. Checklist accionable (orden de ejecución)

**Fase 0**
- [ ] `services/cv-inference/` (Dockerfile + app FastAPI con `/probe` y `/health`).
- [ ] `deploy/gpu/docker-compose.gpu.yml` (cv-inference + tailscale; MediaMTX se suma en F1).
- [ ] Túnel Tailscale: gateway on-site + host GPU en el mismo tailnet.
- [ ] `features/camera_vision/`: `schemas.py`, `crypto.py`, `providers.py`, `service.py` (CameraService), `indexes.py`, `router.py` (CRUD + `/probe` proxy).
- [ ] `config.py`: constantes `CV_*` + `CAMERA_*`.
- [ ] `app.py`: `include_router` + `ensure_camera_indexes` en lifespan.
- [ ] `requirements.txt`: `cryptography`.
- [ ] Frontend: `/video-wall/camaras` + `ConnectCameraModal` + `cameraApi.ts` + `types/camera.ts` + entrada en `Sidebar`.
- [ ] **Validar:** conectar cámara real → snapshot anotado. Medir banda.

**Fase 1**
- [ ] MediaMTX en `docker-compose.gpu.yml` (pull substream, HLS, restream local).
- [ ] `cv-inference`: decode + YOLO + ByteTrack + motor de reglas + POST a `/api/camera/ingest`.
- [ ] `caddy` TLS para `media.pipe-ia.com`.
- [ ] Backend: `/api/camera/ingest`, `events.py` (SSE), `EventService`, `ZoneService`, worker `camera_supervisor_loop`, integración con `alert_dispatcher`.
- [ ] Frontend: `CameraGrid`/`CameraTile` (hls.js + canvas overlay), `useCameraStream`, `ZoneEditor`, `EventFeed`, muro `/video-wall`, detalle `[id]`.
- [ ] **Validar:** muro en vivo + alerta real por intrusión.

**Fase 2**
- [ ] cv-inference: LPR (+OCR) y/o rostros (InsightFace).
- [ ] Backend: `camera_watchlist` + endpoints + match en ingest.
- [ ] Frontend: `WatchlistManager` + vista `/video-wall/watchlist`.
- [ ] **Gate legal** documentado antes de activar rostros.

---

## Apéndice — Puntos de integración verificados en el repo

| Qué | Archivo:línea |
|---|---|
| Registro de routers | `services/paloma-os/app.py:528` (`include_router`) |
| Lifespan startup (connect_db / ensure_indexes) | `app.py:270`, `:276`, `:277` |
| `set_main_loop` (SSE cross-thread) | `app.py:368-369` |
| Arranque de workers | `app.py:375-399` (`bg_manager.start_worker`) |
| FastAPI + auth global | `app.py:462-469` (`dependencies=[Depends(verify_api_key)]`) |
| Mounts estáticos | `app.py:484-485` |
| DB por event-loop | `db.py:109` (`get_db`), `db.py:139` (`ensure_indexes`) |
| Event bus thread-safe | `event_bus.py:37-50` (`_safe_put`), `:71` (`emit`) |
| Wrapper SSE | `core/sse.py:15` (`StreamingSSE`) |
| Worker manager | `workers/background.py:53` (`start_worker`) |
| Patrón de módulo (router/service/indexes) | `features/salud/{router,service,indexes}.py` |
| nginx regla SSE (timeout 1h) | `nginx/nginx.conf:194` (`^/api/.*(?:/stream|/events)`) |
| Sidebar NAV_CONFIG | `frontend/src/components/layout/Sidebar.tsx:85` |
| Wrapper API + auth | `frontend/src/lib/apiBase.ts` (`apiFetch`, `getAuthHeaders`) |
| Hook SSE de referencia | `frontend/src/hooks/useFiscalStream.ts`, `useSSE.ts` |
| Form multi-step de referencia | `frontend/src/components/salud/alergias/AllergyForm.tsx` |
| Card UI | `frontend/src/components/ui/card.tsx` |
```
