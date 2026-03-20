# PlataformaPolitica

Plataforma administrativa de campana politica con backend AI (PalomaOS) y dashboard web (Next.js).

## Estructura

```
PlataformaPolitica/
├── PalomaOS/                  # Backend - FastAPI + AI agents
│   ├── docker-compose.yml     # Levanta PalomaOS + Evolution API (WhatsApp)
│   └── ...
└── PalomaValenciaAdministrativePlatform/  # Frontend - Next.js
    └── ...
```

## Requisitos

- Docker y Docker Compose
- Node.js 18+
- npm

## Setup

### 1. Clonar el repositorio

```bash
git clone git@github.com:TU_USUARIO/PlataformaPolitica.git
cd PlataformaPolitica
```

### 2. Configurar variables de entorno

Copiar los archivos de ejemplo y completar con las credenciales reales:

```bash
# Backend
cp PalomaOS/.env.example PalomaOS/.env

# Frontend
cp PalomaValenciaAdministrativePlatform/.env.example PalomaValenciaAdministrativePlatform/.env
```

Editar ambos archivos `.env` con los valores reales (API keys, Google Sheets IDs, etc).

### 3. Levantar el backend (PalomaOS)

```bash
cd PalomaOS
docker compose up -d
```

Esto levanta:
- **PalomaOS** en `http://localhost:8000` - Backend con agentes AI
- **Evolution API** en `http://localhost:8080` - Bridge de WhatsApp

### 4. Levantar el frontend

```bash
cd PalomaValenciaAdministrativePlatform
npm install
npm run dev
```

El dashboard estara disponible en `http://localhost:3000`.

## Variables de entorno requeridas

Consultar los archivos `.env.example` en cada subcarpeta para ver todas las variables necesarias y su descripcion.
