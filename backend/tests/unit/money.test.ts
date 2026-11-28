import { ivaDesde, propinaSugerida } from '../../src/utils/money';

describe('money (RNF-01, RF-06)', () => {
  it('desglosa el IVA incluido sin duplicarlo', () => {
    expect(ivaDesde(11900)).toEqual({ bruto: 11900, neto: 10000, iva: 1900 });
  });

  it('neto + IVA siempre suma el bruto, con enteros', () => {
    for (const bruto of [1, 1500, 2200, 2500, 9999, 123457]) {
      const { neto, iva } = ivaDesde(bruto);
      expect(Number.isInteger(neto) && Number.isInteger(iva)).toBe(true);
      expect(neto + iva).toBe(bruto);
    }
  });

  it('rechaza montos con decimales', () => {
    expect(() => ivaDesde(1000.5)).toThrow(RangeError);
  });

  it('propina sugerida del 10 % sobre el consumo con IVA', () => {
    expect(propinaSugerida(2000)).toBe(200);
    expect(propinaSugerida(2550)).toBe(255);
    expect(propinaSugerida(2555, 0)).toBe(0);
  });
});
