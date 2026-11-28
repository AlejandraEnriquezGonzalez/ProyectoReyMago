import { permisosDeRol } from '../../src/auth/permisos';

/**
 * PR-NF07 / RNF-07 (parte automatizable): cada perfil recibe las opciones de su función y ninguna ajena.
 * /auth/me entrega esta lista y el frontend muestra solo esas opciones en el menú lateral.
 */
describe('PR-NF07 / RNF-07: opciones adecuadas para cada rol', () => {
  it('Garzón: mesas, pedidos, comandas, cobro de sus mesas y mermas; sin caja, inventario ni reportes', () => {
    expect(permisosDeRol('Garzón').sort()).toEqual(
      [
        'comandas:entregar',
        'inventario:merma',
        'menu:ver',
        'mesas:ver',
        'pedidos:mesa',
        'ventas:cobrar',
      ].sort(),
    );
  });

  it('Cajero: caja, cobro, pedidos para llevar y anulaciones; sin inventario ni reportes', () => {
    const p = permisosDeRol('Cajero');
    expect(p).toEqual(
      expect.arrayContaining(['caja:gestionar', 'ventas:cobrar', 'pedidos:llevar', 'pedidos:anular-enviado']),
    );
    expect(p).not.toEqual(expect.arrayContaining(['inventario:gestionar']));
    expect(p).not.toContain('reportes:ver');
  });

  it('Jefe de Local: inventario, reportes, mesas y anulaciones; no gestiona trabajadores, menú, caja ni cobra', () => {
    const p = permisosDeRol('Jefe de Local');
    expect(p).toEqual(
      expect.arrayContaining([
        'inventario:gestionar',
        'reportes:ver',
        'mesas:gestionar',
        'pedidos:anular-enviado',
      ]),
    );
    for (const ajeno of ['usuarios:gestionar', 'menu:gestionar', 'caja:gestionar', 'ventas:cobrar'] as const)
      expect(p).not.toContain(ajeno);
  });

  it('Administrador: todas las opciones', () => {
    expect(permisosDeRol('Administrador')).toHaveLength(14);
  });

  it('Cocina y Barra: sin opciones en esta etapa (reciben comandas impresas)', () => {
    expect(permisosDeRol('Cocina')).toEqual([]);
    expect(permisosDeRol('Barra')).toEqual([]);
  });
});
