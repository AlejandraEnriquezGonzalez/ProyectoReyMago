# Base de datos completa (`rey_mago.sql`)

Respaldo de la base MySQL que funciona en local: **estructura + datos**.

Incluye:

- Las 20 tablas, con sus claves foráneas e índices.
- Las **40 restricciones CHECK** (montos de pago mayores a 0, `total_pagado = subtotal + IVA + propina`, stock entre 0 y la cantidad inicial, etc.).
- La vista `alerta_stock`.
- La tabla `migrations` con las 7 migraciones ya marcadas como aplicadas. Así, si después se corre `npm run migration:run`, no se intenta crear todo de nuevo.
- Los datos de prueba: unos 1.300 pedidos y ventas, lotes, cajas, mesas, productos y 6 usuarios.

> **Importante:** no crees las tablas a mano. Las validaciones de la base (CHECK) solo existen si la base se crea con este archivo o con `npm run migration:run`.

## Importar en AWS RDS (MySQL 8)

1. En RDS, crea la base vacía:

   ```sql
   CREATE DATABASE rey_mago CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
   ```

2. Importa el archivo desde la carpeta `backend`:

   ```bash
   mysql -h <endpoint-rds> -u <usuario> -p rey_mago < database/rey_mago.sql
   ```

   También sirve MySQL Workbench: *Server → Data Import → Import from Self-Contained File*, eligiendo la base `rey_mago`.

3. En el `.env` del backend en AWS, apunta `DB_HOST`, `DB_USER`, `DB_PASSWORD` y `DB_NAME` a RDS.

4. Revisa que el *parameter group* de RDS tenga `time_zone = America/Santiago` (lo explica la guía de despliegue).

5. Despliega el backend con el código actual de `main`. Varias validaciones también viven en el backend, por ejemplo que los pagos sumen exactamente el total al cobrar.

## Comprobar que quedó bien

```sql
SELECT COUNT(*) FROM information_schema.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = 'rey_mago';  -- debe dar 40
SELECT COUNT(*) FROM migrations;                                                               -- debe dar 7
```

## Usuarios incluidos

`admin@reymago.cl`, `jefe@reymago.cl`, `caja@reymago.cl`, `camila@reymago.cl`, `jorge@reymago.cl`, `cocina@reymago.cl`.
Los usuarios demo usan la contraseña `Demo.1234`. La del administrador es la que se definió en el `.env` local al correr el seed.

## Respaldos de los servidores (`respaldos/`)

`rey_mago.sql` es la base de ejemplo del equipo y sí está en el repositorio.
Los respaldos que se sacan de un servidor (pruebas o producción) van en `database/respaldos/`,
que está en `.gitignore` porque contienen datos reales. **No los subas a GitHub.**

| Archivo | Origen | Fecha |
|---|---|---|
| `respaldos/rey_mago_aws-pruebas_2026-11-22.sql` | Servidor de pruebas AWS (EC2 en Ohio, MySQL 8.4) | 22-11-2026 |

Sacar un respaldo nuevo en el servidor:

```bash
sudo mysqldump --single-transaction --routines --triggers rey_mago > rey_mago_AAAA-MM-DD.sql
```

Restaurarlo en un MySQL local (desde la carpeta `backend`):

```bash
mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS rey_mago CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
mysql -u root -p rey_mago < database/respaldos/rey_mago_aws-pruebas_2026-11-22.sql
```
