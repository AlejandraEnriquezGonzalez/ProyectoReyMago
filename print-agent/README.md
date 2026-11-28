# Agente de impresión Rey Mago

Programa que corre en **un PC del local** (Windows, macOS o Linux). Cada pocos segundos pregunta al POS
(que estará en AWS) si hay comandas nuevas y las imprime en la impresora de **Cocina** o de **Barra**, en orden de llegada.

```
 POS en AWS  ◄── consulta cada 3 s (HTTPS) ──  PC del local con este agente ──► Impresora Cocina
 (cola de impresión)                                                        └──► Impresora Barra
```

El agente es el que se conecta al POS, nunca al revés. Por eso no hace falta abrir puertos en el router del local.

## Requisitos
- Node.js 24 o superior (https://nodejs.org). No necesita librerías adicionales.
- Impresoras térmicas compatibles con **ESC/POS** (casi todas: Epson, Bixolon, Xprinter, 3nStar, etc.), papel de 80 mm (o 58 mm).

## Cómo se conectan las impresoras
| Modo | Conexión | Configuración |
|---|---|---|
| `red` (**recomendado**) | Cable de red (Ethernet) al router del local | IP fija de la impresora y puerto (normalmente 9100) |
| `sistema` | Cable USB al PC donde corre el agente | Nombre de la impresora instalada en el sistema |
| `archivo` | No imprime (pruebas) | Guarda cada ticket como `.txt` en `salida/` |

- Con **cable de red**, las impresoras pueden estar en cualquier lugar del local; solo necesitan un punto de red.
  Asigna una IP fija a cada impresora (desde su panel o desde el router).
- Con **USB**, la impresora debe estar físicamente cerca del PC del agente (los cables USB miden pocos metros).
  - **Windows**: comparte la impresora (Propiedades → Compartir) con el nombre que indiques en `*_NOMBRE`.
  - **macOS/Linux**: el nombre es el que aparece en `lpstat -p`.

## Instalación
1. Copia la carpeta `print-agent` al PC del local.
2. Copia `.env.example` como `.env` y completa:
   - `API_URL`: dirección del POS terminada en `/api` (en AWS, la que entregue el equipo de despliegue).
   - `AGENTE_CLAVE`: la misma clave que `PRINT_AGENT_API_KEY` del backend.
   - Modo e IP o nombre de cada impresora.
3. Prueba las impresoras (imprime un ticket de prueba en cada una):
   ```
   npm run prueba
   ```
4. Inicia el agente:
   ```
   npm start
   ```

### Que arranque solo al encender el PC
- **Windows**: crea una tarea en el *Programador de tareas* que, "al iniciar sesión", ejecute `npm start`
  con la carpeta `print-agent` como directorio de inicio.
- **macOS/Linux**: usa un servicio (launchd o systemd) o `pm2` (`npm i -g pm2 && pm2 start "npm start" --name agente && pm2 save && pm2 startup`).

## Qué imprime
- **Comanda**: área, mesa (o "Para llevar") y número de pedido, responsable (garzón o Caja), hora, productos y nota.
- **ANULACIÓN**: cuando Caja anula productos que aún no se entregan, con el motivo.
- **REIMPRESIÓN**: cuando se pide volver a imprimir una comanda (para no prepararla dos veces).

## Si algo falla
- Si una impresora no responde, el agente avisa al POS y reintenta en cada ciclo, hasta 5 intentos.
- En el POS, la pantalla **Comandas** muestra un aviso cuando hay tickets con error o que llevan más de 1 minuto sin imprimirse, con un botón para reintentarlos.
- Si el agente pierde Internet, al reconectarse imprime lo pendiente en orden.
- Limitación: si la impresora imprime pero se corta la conexión antes de confirmarlo, ese ticket puede salir dos veces.

## Desarrollo
```
npm test        # pruebas (formato del ticket, ESC/POS, modos de envío y bucle)
```
