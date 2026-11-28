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


| Script                                             | Qué hace                                                                         |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `npm run dev`                                      | Servidor con recarga automática                                                  |
| `npm run build` / `npm start`                      | Compila a `dist/` y ejecuta (producción)                                         |
| `npm test`                                         | Pruebas (Jest + Supertest)                                                        |
| `npm run test:carga`                               | Prueba de rendimiento con volumen (RNF-04): 27.000 ventas y usuarios simultáneos |
| `npm run lint`                                     | Revisión de código (ESLint)                                                     |
| `npm run migration:run`                            | Aplica migraciones pendientes                                                     |
| `npm run seed`                                     | Carga datos base (roles, admin, categorías, proveedor genérico)                 |
| `npm run seed:demo`                                | Además carga datos de ejemplo (contraseña de usuarios demo: `Demo.1234`)        |
| `npm run migration:run:prod` / `npm run seed:prod` | Igual que arriba, sobre el código compilado (producción)                        |
