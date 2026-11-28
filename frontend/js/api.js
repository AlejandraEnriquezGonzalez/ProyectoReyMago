// Cliente de la API REST. La sesión viaja en una cookie httpOnly: aquí no se manejan tokens.

export class ApiError extends Error {
  constructor(status, mensaje, detalles) {
    super(mensaje);
    this.status = status;
    this.detalles = detalles;
  }
}

async function solicitud(metodo, ruta, cuerpo, { redirigirSiNoHaySesion = true } = {}) {
  let res;
  try {
    res = await fetch(`/api${ruta}`, {
      method: metodo,
      credentials: 'same-origin',
      headers: cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    });
  } catch {
    throw new ApiError(0, 'No se pudo conectar con el servidor. Revisa tu conexión a Internet.');
  }

  const datos = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    // Sesión vencida o cuenta deshabilitada: volver al login (salvo en el propio login).
    if (res.status === 401 && redirigirSiNoHaySesion && !location.pathname.startsWith('/pages/login')) {
      const volver = encodeURIComponent(location.pathname + location.search);
      location.href = `/pages/login.html?volver=${volver}`;
    }
    throw new ApiError(res.status, datos?.error ?? `Error ${res.status}`, datos?.details);
  }
  return datos;
}

export const api = {
  get: (ruta, opciones) => solicitud('GET', ruta, undefined, opciones),
  post: (ruta, cuerpo = {}) => solicitud('POST', ruta, cuerpo),
  put: (ruta, cuerpo = {}) => solicitud('PUT', ruta, cuerpo),
  patch: (ruta, cuerpo = {}) => solicitud('PATCH', ruta, cuerpo),
  del: (ruta) => solicitud('DELETE', ruta),
};
