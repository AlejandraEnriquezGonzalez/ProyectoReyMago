import { calcularDv, formatearRut, validarRut } from '../../src/utils/rut';

describe('rut', () => {
  it('calcula el dígito verificador', () => {
    expect(calcularDv('11111111')).toBe('1');
    expect(calcularDv('12345678')).toBe('5');
  });

  it('valida RUT con y sin formato, incluido DV K', () => {
    expect(validarRut('12.345.678-5')).toBe(true);
    expect(validarRut('123456785')).toBe(true);
    expect(validarRut('10.000.013-k')).toBe(true);
    expect(validarRut('12.345.678-9')).toBe(false);
    expect(validarRut('abc')).toBe(false);
  });

  it('formatea con puntos y guion', () => {
    expect(formatearRut('123456785')).toBe('12.345.678-5');
    expect(formatearRut('98765433')).toBe('9.876.543-3');
    expect(() => formatearRut('12345678-0')).toThrow();
  });
});
