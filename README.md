# Rey Mago POS

Sistema de punto de venta para Rey Mago.

- **Backend:** Node.js 24 + Express + TypeORM + MySQL 8.4 (TypeScript) — carpeta `backend/`
- **Frontend:** HTML + CSS + JavaScript, servido por el mismo Express — carpeta `frontend/`
- **Agente de impresión:** programa local que imprime las comandas de Cocina y Barra — carpeta `print-agent/`
- **Documentación:** requerimientos y diagramas originales en `Documentos/`; decisiones en `docs/`

## Requisitos
- Node.js 24 LTS (`brew install node@24`)
- MySQL 8.4 (`brew install mysql@8.4`)

## Puesta en marcha (desarrollo)
```bash
cd backend
cp .env.example .env        # completar credenciales
npm install
npm run migration:run       # crea las tablas
npm run seed                # roles, administrador inicial y datos base
npm run seed:demo           # (opcional) usuarios, productos, mesas y lotes de ejemplo
npm run dev                 # http://localhost:3000
```

## Scripts del backend
| Script | Qué hace |
|---|---|
| `npm run dev` | Servidor con recarga automática |
| `npm run build` / `npm start` | Compila a `dist/` y ejecuta (producción) |
| `npm test` | Pruebas (Jest + Supertest) |
| `npm run test:carga` | Prueba de rendimiento con volumen (RNF-04): 27.000 ventas y usuarios simultáneos |
| `npm run lint` | Revisión de código (ESLint) |
| `npm run migration:run` | Aplica migraciones pendientes |
| `npm run seed` | Carga datos base (roles, admin, categorías, proveedor genérico) |
| `npm run seed:demo` | Además carga datos de ejemplo (contraseña de usuarios demo: `Demo.1234`) |
| `npm run migration:run:prod` / `npm run seed:prod` | Igual que arriba, sobre el código compilado (producción) |

## Pruebas
Las pruebas usan la base `rey_mago_test` (se recrea en cada ejecución desde las migraciones).
- Trazabilidad de los casos PR-01..20 y PR-NF01..09: [docs/casos-de-prueba.md](docs/casos-de-prueba.md)
- Rendimiento medido con volumen: [docs/rendimiento.md](docs/rendimiento.md)

## Despliegue
El despliegue en AWS lo realiza otro equipo: guía completa en [docs/despliegue-aws.md](docs/despliegue-aws.md)
(RDS con `time_zone` America/Santiago, variables de entorno, build, migraciones, balanceador y agente de impresión).
La aplicación se configura solo con variables de entorno y expone `GET /api/health` (503 si no hay conexión con MySQL).

## Documentación
| Documento | Contenido |
|---|---|
| [docs/API.md](docs/API.md) | Endpoints de la API REST |
| [docs/despliegue-aws.md](docs/despliegue-aws.md) | Guía de despliegue en AWS |
| [docs/casos-de-prueba.md](docs/casos-de-prueba.md) | Casos de prueba y su verificación |
| [docs/rendimiento.md](docs/rendimiento.md) | Prueba de carga con volumen |
| [docs/decisiones-modelo.md](docs/decisiones-modelo.md) · [docs/permisos.md](docs/permisos.md) | Decisiones del modelo y matriz de permisos |
| [docs/documentacion-v2/](docs/documentacion-v2/) | Word v2 (RF, RNF, diccionario, casos de prueba) y diagramas en draw.io ([abrir en el navegador](docs/documentacion-v2/abrir-diagramas.html)) |
