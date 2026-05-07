# PlataformaPolitica - Paloma Valencia

Plataforma administrativa multi-agente para campana politica. Incluye 12 agentes de IA especializados, integracion con WhatsApp, analisis territorial y sistema de alertas en tiempo real.

## Arquitectura

```
Frontend (Next.js / Vercel)
    |
    |-- API Rewrites (/api/*)
    |
Backend PalomaOS (FastAPI / Render)
    |-- DeepSeek LLM (12 agentes IA)
    |-- MongoDB Atlas (persistencia)
    |-- Google Sheets (usuarios, actores politicos)
    |
Baileys Bridge (Node.js / Render)
    |-- WhatsApp Web API
```

| Componente | Tecnologia | Hosting |
|---|---|---|
| Frontend | Next.js 16, React 19, Tailwind CSS v4 | Vercel (free) |
| Backend IA | FastAPI, Python 3.11, DeepSeek | Render (free) |
| WhatsApp Bridge | Node.js, Baileys | Render (free) |
| Base de datos | MongoDB Atlas (motor async) | Atlas (free, 512MB) |
| Datos de usuarios | Google Sheets API | Google Cloud |

---

## Requisitos previos

- Cuenta en [GitHub](https://github.com)
- Cuenta en [Vercel](https://vercel.com) (free)
- Cuenta en [Render](https://render.com) (free)
- Cuenta en [MongoDB Atlas](https://www.mongodb.com/atlas) (free)
- Cuenta en [DeepSeek](https://platform.deepseek.com) (API key)
- Google Cloud Service Account con acceso a Google Sheets API

---

## Paso 1: Clonar el repositorio

```bash
git clone https://github.com/LizcanoJuan1010/PlataformaPolitica.git
cd PlataformaPolitica/PalomaValenciaAdministrativePlatform
```

---

## Paso 2: Configurar MongoDB Atlas (base de datos)

1. Ir a [mongodb.com/atlas](https://www.mongodb.com/cloud/atlas/register) y crear una cuenta
2. Crear un nuevo **Cluster**:
   - Seleccionar **M0 FREE** (Shared)
   - Region: el mas cercano a tu ubicacion
   - Nombre del cluster: `paloma-cluster` (o cualquier nombre)
3. En **Database Access** (menu izquierdo):
   - Click **Add New Database User**
   - Metodo: Password
   - Username: `paloma_admin`
   - Password: generar una segura y **guardarla**
   - Role: `Read and write to any database`
   - Click **Add User**
4. En **Network Access** (menu izquierdo):
   - Click **Add IP Address**
   - Click **Allow Access from Anywhere** (`0.0.0.0/0`)
   - Esto es necesario para que Render pueda conectarse
   - Click **Confirm**
5. En **Database** (menu izquierdo):
   - Click **Connect** en tu cluster
   - Seleccionar **Drivers**
   - Copiar el connection string. Se ve asi:
   ```
   mongodb+srv://paloma_admin:<password>@paloma-cluster.xxxxx.mongodb.net/?retryWrites=true&w=majority
   ```
   - Reemplazar `<password>` con la password real
   - Agregar el nombre de la base de datos antes del `?`:
   ```
   mongodb+srv://paloma_admin:TU_PASSWORD@paloma-cluster.xxxxx.mongodb.net/paloma_os?retryWrites=true&w=majority
   ```
   - **Guardar este string completo** — lo necesitaras en los pasos siguientes

---

## Paso 3: Obtener API Key de DeepSeek

1. Ir a [platform.deepseek.com](https://platform.deepseek.com)
2. Crear cuenta e iniciar sesion
3. Ir a **API Keys**
4. Click **Create new API key**
5. Copiar la key (empieza con `sk-...`)
6. **Guardar la key** — la necesitaras en los pasos siguientes

---

## Paso 4: Configurar Google Sheets (service account)

1. Ir a [Google Cloud Console](https://console.cloud.google.com)
2. Crear un nuevo proyecto (o usar uno existente)
3. Habilitar la **Google Sheets API**:
   - Ir a **APIs & Services > Library**
   - Buscar "Google Sheets API"
   - Click **Enable**
4. Crear una **Service Account**:
   - Ir a **APIs & Services > Credentials**
   - Click **Create Credentials > Service Account**
   - Nombre: `paloma-sheets`
   - Click **Create and Continue** > **Done**
5. Generar la key:
   - Click en la service account que creaste
   - Tab **Keys** > **Add Key > Create new key**
   - Formato: **JSON**
   - Se descargara un archivo `.json`
6. Del archivo JSON, necesitaras:
   - `client_email` — este es tu `PALOMA_MAIL`
   - `private_key` — este es tu `PALOMA_KEY`
7. En tu Google Sheet principal:
   - Abrir el sheet
   - Click **Compartir**
   - Agregar el `client_email` como editor
   - El ID del sheet esta en la URL: `docs.google.com/spreadsheets/d/{ESTE_ES_EL_ID}/edit`

---

## Paso 5: Desplegar backend en Render

### 5.1 Crear cuenta y conectar repo

1. Ir a [render.com](https://render.com) y crear cuenta
2. Click **New > Blueprint**
3. Conectar tu cuenta de GitHub
4. Seleccionar el repositorio `PlataformaPolitica`
5. Render detectara automaticamente el `render.yaml` y creara 2 servicios:
   - `paloma-os` (Python/FastAPI)
   - `baileys-bridge` (Node.js)

### 5.2 Configurar variables de entorno en paloma-os

En el dashboard de Render, ir al servicio **paloma-os** > **Environment**:

| Variable | Valor | Descripcion |
|---|---|---|
| `MONGODB_URI` | `mongodb+srv://user:pass@cluster.mongodb.net/paloma_os?retryWrites=true&w=majority` | Connection string de Atlas (Paso 2) |
| `MONGODB_DB_NAME` | `paloma_os` | Nombre de la base de datos |
| `OPENAI_API_KEY` | `sk-...` | API key de DeepSeek (Paso 3) |
| `OPENAI_API_BASE` | `https://api.deepseek.com/v1` | Endpoint de DeepSeek |
| `MODEL_NAME` | `deepseek-v4-flash` | Modelo a usar (V4 Flash directo; soporta toggle thinking) |
| `PALOMA_KEY` | `-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n` | Private key del service account (Paso 4) |
| `PALOMA_MAIL` | `tu-sa@proyecto.iam.gserviceaccount.com` | Email del service account |
| `GOOGLE_SHEET_ID_MAIN` | El ID de tu Google Sheet principal | Esta en la URL del sheet |
| `TERRITORIAL_SHEETS_ID` | ID del sheet territorial | Sheet de analisis territorial |
| `TERRITORIAL_SHEET_GID` | GID de la pestana | Numero despues de `#gid=` en la URL |
| `ALLOWED_ORIGINS` | `https://TU-PROYECTO.vercel.app` | URL del frontend (actualizar despues del Paso 6) |
| `EVOLUTION_API_URL` | `https://baileys-bridge.onrender.com` | URL del bridge WhatsApp en Render |
| `EVOLUTION_API_KEY` | Tu API key de Evolution | Para autenticar con el bridge |

### 5.3 Verificar deploy

- Esperar a que termine el build (2-5 minutos)
- Visitar: `https://paloma-os.onrender.com/health`
- Deberia responder: `{"status": "ok", "agents_loaded": 12}`

> **Nota**: En Render free tier, el servicio se duerme despues de 15 minutos de inactividad. El primer request puede tardar 30-60 segundos.

---

## Paso 6: Desplegar frontend en Vercel

### 6.1 Crear proyecto

1. Ir a [vercel.com](https://vercel.com) y crear cuenta
2. Click **Add New > Project**
3. Importar el repositorio `PlataformaPolitica` desde GitHub
4. Configurar:
   - **Root Directory**: `PalomaValenciaAdministrativePlatform`
   - **Framework Preset**: Next.js (auto-detectado)
   - **Build Command**: `npm run build` (default)
   - **Output Directory**: `.next` (default)

### 6.2 Configurar variables de entorno

En Vercel > tu proyecto > **Settings > Environment Variables**:

| Variable | Valor | Descripcion |
|---|---|---|
| `PALOMA_OS_URL` | `https://paloma-os.onrender.com` | URL del backend en Render |
| `NEXT_PUBLIC_PALOMA_OS_URL` | `https://paloma-os.onrender.com` | Misma URL (accesible desde el browser) |
| `PALOMA_KEY` | `-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n` | Misma key del Paso 4 |
| `PALOMA_MAIL` | `tu-sa@proyecto.iam.gserviceaccount.com` | Mismo email del Paso 4 |
| `GOOGLE_SHEET_ID_MAIN` | ID del sheet principal | Sheet con usuarios y actores |
| `GOOGLE_SHEET_ID_COMMENTS` | ID del sheet de comentarios | Sheet para comentarios del equipo |
| `GOOGLE_SHEET_ID_NOTES` | ID del sheet de notas | Sheet para notas internas |
| `ENCRYPTION_KEY` | Generar: `openssl rand -hex 32` | 64 caracteres hex para encriptar datos |
| `NEXTAUTH_SECRET` | Generar: `openssl rand -base64 32` | Secret para sesiones de NextAuth |
| `NEXTAUTH_URL` | `https://TU-PROYECTO.vercel.app` | URL publica del frontend |
| `EVOLUTION_API_URL` | `https://baileys-bridge.onrender.com` | URL del bridge WhatsApp |
| `EVOLUTION_API_KEY` | Tu API key de Evolution | Para autenticar con el bridge |
| `ELECTION_DATE` | `2026-05-31` | Fecha de elecciones (para countdown) |
| `EMERGENCY_EMAIL` | Tu email de emergencia | Login de backup si Sheets falla |
| `EMERGENCY_PASSWORD` | Password segura | Password del login de emergencia |
| `TERRITORIAL_SHEETS_ID` | ID del sheet territorial | Sheet con datos de puestos de votacion |
| `TERRITORIAL_SHEET_GID` | GID numerico | Numero de la pestana en el sheet |

### 6.3 Deploy

- Click **Deploy**
- Esperar a que termine (1-3 minutos)
- Copiar la URL del proyecto (ej: `https://plataforma-politica.vercel.app`)

---

## Paso 7: Conectar frontend con backend (CORS)

Despues de obtener la URL de Vercel, actualizar en Render:

1. Ir a Render > servicio `paloma-os` > **Environment**
2. Actualizar `ALLOWED_ORIGINS` con la URL de Vercel:
   ```
   https://TU-PROYECTO.vercel.app
   ```
3. El servicio se re-desplegara automaticamente

---

## Paso 8: Configurar keep-alive (evitar que Render se duerma)

Render free tier apaga los servicios despues de 15 minutos sin trafico. Para evitar esto:

1. Ir a [UptimeRobot](https://uptimerobot.com) y crear cuenta (free)
2. Crear 2 monitores tipo **HTTP(s)**:
   - **Monitor 1**:
     - URL: `https://paloma-os.onrender.com/health`
     - Intervalo: **5 minutos**
   - **Monitor 2**:
     - URL: `https://baileys-bridge.onrender.com/health`
     - Intervalo: **5 minutos**

Esto mantendra ambos servicios activos 24/7.

---

## Desarrollo local

### Frontend (Next.js)

```bash
cd PalomaValenciaAdministrativePlatform
cp .env.example .env
# Editar .env con tus valores
npm install
npm run dev
# Abre http://localhost:3000
```

### Backend (PalomaOS)

```bash
cd PalomaValenciaAdministrativePlatform/services/paloma-os
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Editar .env con tus valores
uvicorn app:app --host 0.0.0.0 --port 8000 --reload
# Abre http://localhost:8000/health
```

> **Nota**: Sin `MONGODB_URI`, el backend usa archivos JSON locales como fallback. Todo funciona igual, pero los datos no persisten entre reinicios en produccion.

### Baileys Bridge (WhatsApp)

```bash
cd PalomaValenciaAdministrativePlatform/services/baileys-bridge
npm install
node index.js
# Corre en http://localhost:8080
```

---

## Estructura del proyecto

```
PalomaValenciaAdministrativePlatform/
|-- src/                          # Frontend Next.js
|   |-- app/                      # Paginas (App Router)
|   |   |-- paloma-os/            # Panel de agentes IA
|   |   |-- whatsapp/             # Modulos WhatsApp
|   |   |-- territorial/          # Analisis territorial
|   |-- components/               # Componentes React
|   |-- hooks/                    # Custom hooks
|   |-- lib/                      # Utilidades
|
|-- services/
|   |-- paloma-os/                # Backend FastAPI
|   |   |-- agents/               # Definiciones YAML de 12 agentes
|   |   |-- app.py                # Servidor principal
|   |   |-- db.py                 # Conexion MongoDB Atlas
|   |   |-- agents.py             # Orquestador de agentes
|   |   |-- memory.py             # Memoria persistente
|   |   |-- conversations.py      # Historial de conversaciones
|   |   |-- alerts.py             # Sistema de alertas
|   |   |-- whatsapp_storage.py   # Storage WhatsApp (6 colecciones)
|   |   |-- whatsapp_handler.py   # Webhook handler
|   |   |-- tools.py              # Herramientas de agentes
|   |   |-- config.py             # Configuracion central
|   |
|   |-- baileys-bridge/           # WhatsApp Web bridge
|       |-- index.js              # Servidor Express + Baileys
|
|-- render.yaml                   # Blueprint de Render (2 servicios)
|-- .env.example                  # Template de variables de entorno
```

---

## Credenciales de acceso

Los usuarios se gestionan desde Google Sheets. La hoja principal debe tener una pestana con las columnas:

| email | password | name | role |
|---|---|---|---|
| admin@ejemplo.com | (encriptado) | Admin | admin |

Si Google Sheets no responde, existe un login de emergencia configurado con `EMERGENCY_EMAIL` y `EMERGENCY_PASSWORD`.

---

## Troubleshooting

### El backend no inicia en Render
- Verificar que `PYTHON_VERSION` este en `3.11` en las env vars
- Revisar los logs en Render Dashboard > servicio > **Logs**
- Si dice "MONGODB_URI", verificar que el connection string sea correcto

### La base de datos no conecta
- Verificar en MongoDB Atlas > **Network Access** que `0.0.0.0/0` este permitido
- Verificar que el usuario y password sean correctos en el connection string
- Verificar que el cluster este activo (los clusters M0 se pausan despues de 60 dias de inactividad)

### El frontend no se conecta al backend
- Verificar que `PALOMA_OS_URL` en Vercel apunte a la URL correcta de Render
- Verificar que `ALLOWED_ORIGINS` en Render incluya la URL de Vercel
- Los rewrites en `next.config.ts` proxean `/api/*` al backend

### Los servicios de Render se duermen
- Configurar UptimeRobot como se indica en el Paso 8
- El primer request despues de dormir tarda 30-60 segundos (cold start)

### WhatsApp no conecta
- El bridge necesita escanear un QR code la primera vez
- Acceder al endpoint `/api/whatsapp/qr/{instance_name}` para obtener el QR
- La sesion se guarda en `/tmp/instances` (efimero en Render — requiere re-escaneo tras deploy)

---

## Referencia rapida: todas las variables de entorno

### Backend (`services/paloma-os/.env`)

```bash
# MongoDB Atlas
MONGODB_URI="mongodb+srv://user:pass@cluster.mongodb.net/paloma_os?retryWrites=true&w=majority"
MONGODB_DB_NAME="paloma_os"

# DeepSeek LLM
OPENAI_API_KEY="sk-tu-api-key-de-deepseek"
OPENAI_API_BASE="https://api.deepseek.com/v1"
MODEL_NAME="deepseek-v4-flash"

# Evolution API (WhatsApp)
EVOLUTION_API_URL="https://baileys-bridge.onrender.com"
EVOLUTION_API_KEY="tu-evolution-api-key"

# CORS
ALLOWED_ORIGINS="https://tu-proyecto.vercel.app"

# Google Sheets
PALOMA_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
PALOMA_MAIL="tu-sa@proyecto.iam.gserviceaccount.com"
GOOGLE_SHEET_ID_MAIN="id-del-sheet-principal"
TERRITORIAL_SHEETS_ID="id-del-sheet-territorial"
TERRITORIAL_SHEET_GID="gid-numerico"
```

### Frontend (`.env`)

```bash
# Backend
PALOMA_OS_URL="https://paloma-os.onrender.com"
NEXT_PUBLIC_PALOMA_OS_URL="https://paloma-os.onrender.com"

# Google Sheets
PALOMA_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
PALOMA_MAIL="tu-sa@proyecto.iam.gserviceaccount.com"
GOOGLE_SHEET_ID_MAIN="id-del-sheet-principal"
GOOGLE_SHEET_ID_COMMENTS="id-del-sheet-comentarios"
GOOGLE_SHEET_ID_NOTES="id-del-sheet-notas"

# Auth y seguridad
ENCRYPTION_KEY="64-caracteres-hex"
NEXTAUTH_SECRET="secret-base64"
NEXTAUTH_URL="https://tu-proyecto.vercel.app"

# WhatsApp
EVOLUTION_API_URL="https://baileys-bridge.onrender.com"
EVOLUTION_API_KEY="tu-evolution-api-key"

# Otros
ELECTION_DATE="2026-05-31"
EMERGENCY_EMAIL="email-de-emergencia"
EMERGENCY_PASSWORD="password-de-emergencia"
TERRITORIAL_SHEETS_ID="id-del-sheet-territorial"
TERRITORIAL_SHEET_GID="gid-numerico"
```
