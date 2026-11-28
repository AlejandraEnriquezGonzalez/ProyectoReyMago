// Lee la configuración desde variables de entorno (archivo .env).

const MODOS = ['red', 'sistema', 'archivo'];

function impresora(prefijo, env) {
  const modo = (env[`${prefijo}_MODO`] ?? 'archivo').trim().toLowerCase();
  if (!MODOS.includes(modo)) throw new Error(`${prefijo}_MODO debe ser: ${MODOS.join(', ')}`);
  const cfg = {
    modo,
    host: env[`${prefijo}_HOST`]?.trim(),
    puerto: Number(env[`${prefijo}_PUERTO`] ?? 9100),
    nombre: env[`${prefijo}_NOMBRE`]?.trim(),
  };
  if (modo === 'red' && !cfg.host) throw new Error(`Falta ${prefijo}_HOST (IP de la impresora)`);
  if (modo === 'sistema' && !cfg.nombre) throw new Error(`Falta ${prefijo}_NOMBRE (nombre de la impresora en el sistema)`);
  if (modo === 'sistema' && !/^[\w .-]+$/.test(cfg.nombre)) throw new Error(`${prefijo}_NOMBRE contiene caracteres no permitidos`);
  return cfg;
}

export function leerConfig(env = process.env) {
  const apiUrl = (env.API_URL ?? '').replace(/\/+$/, '');
  if (!apiUrl) throw new Error('Falta API_URL');
  if (!env.AGENTE_CLAVE) throw new Error('Falta AGENTE_CLAVE');
  return {
    apiUrl,
    clave: env.AGENTE_CLAVE,
    intervaloMs: Math.max(1000, Number(env.INTERVALO_MS ?? 3000)),
    ancho: Number(env.ANCHO_COLUMNAS ?? 48),
    zonaHoraria: env.ZONA_HORARIA ?? 'America/Santiago',
    salidaDir: env.SALIDA_DIR ?? './salida',
    impresoras: { Cocina: impresora('COCINA', env), Barra: impresora('BARRA', env) },
  };
}
