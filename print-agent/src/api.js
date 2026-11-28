// Cliente HTTP de la API del POS para el agente.

export function crearApi({ apiUrl, clave }, fetchImpl = globalThis.fetch) {
  async function llamar(metodo, ruta, cuerpo) {
    const res = await fetchImpl(`${apiUrl}${ruta}`, {
      method: metodo,
      headers: { 'X-Agente-Clave': clave, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      signal: AbortSignal.timeout(10000),
    });
    const datos = await res.json().catch(() => null);
    if (!res.ok) throw new Error(`API ${res.status}: ${datos?.error ?? res.statusText}`);
    return datos;
  }
  return {
    trabajos: (destino, limite = 10) => llamar('GET', `/agente/trabajos?destino=${encodeURIComponent(destino)}&limite=${limite}`),
    impreso: (id) => llamar('POST', `/agente/trabajos/${id}/impreso`),
    error: (id, mensaje) => llamar('POST', `/agente/trabajos/${id}/error`, { mensaje: String(mensaje).slice(0, 255) }),
  };
}
