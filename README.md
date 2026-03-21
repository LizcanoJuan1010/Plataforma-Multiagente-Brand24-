# PlataformaPolitica

Plataforma administrativa de campana politica con backend AI (PalomaOS) y dashboard web (Next.js).

## Estructura

```
PlataformaPolitica/
└── PalomaValenciaAdministrativePlatform/   # Proyecto principal
    ├── src/                                 # Frontend - Next.js 16, React 19
    ├── services/
    │   ├── paloma-os/                       # Backend - FastAPI + 12 agentes IA
    │   │   └── docker-compose.yml           # Levanta backend + WhatsApp bridge
    │   └── baileys-bridge/                  # WhatsApp bridge - Node.js + Baileys
    ├── render.yaml                          # Blueprint para deploy en Render
    └── .env.example                         # Variables de entorno del frontend
```

## Requisitos

- Docker y Docker Compose
- Node.js 20+ y npm
- Python 3.11+ (solo si corres el backend sin Docker)

## Setup rapido (local)

### 1. Clonar

```bash
git clone https://github.com/LizcanoJuan1010/PlataformaPolitica.git
cd PlataformaPolitica/PalomaValenciaAdministrativePlatform
```

### 2. Configurar variables de entorno

```bash
# Backend (ver .env.example para descripcion de cada variable)
cp services/paloma-os/.env.example services/paloma-os/.env

# Frontend
cp .env.example .env
```

Editar ambos archivos `.env` con los valores reales (API keys, Google Sheets IDs, etc).

### 3. Levantar backend + WhatsApp bridge (Docker)

```bash
cd services/paloma-os
docker compose up -d
```

Esto levanta:
- **PalomaOS** en `http://localhost:8000` - Backend con agentes AI, compliance, monitor, profiler
- **Baileys Bridge** en `http://localhost:8080` - Bridge de WhatsApp via Baileys

### 4. Levantar frontend

```bash
# Desde PalomaValenciaAdministrativePlatform/
npm install
npm run dev
```

Dashboard en `http://localhost:3000`.

## Deploy en produccion

Ver la guia completa de deploy (Vercel + Render + MongoDB Atlas) en [PalomaValenciaAdministrativePlatform/README.md](PalomaValenciaAdministrativePlatform/README.md).

## Variables de entorno

Consultar los archivos `.env.example`:
- **Frontend:** `PalomaValenciaAdministrativePlatform/.env.example`
- **Backend:** `PalomaValenciaAdministrativePlatform/services/paloma-os/.env.example`
