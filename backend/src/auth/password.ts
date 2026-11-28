import bcrypt from 'bcryptjs';

/** Costo de bcrypt (RNF-05). 12 ≈ 200-300 ms por hash: lento para ataques, aceptable para un login. */
export const BCRYPT_COST = process.env.NODE_ENV === 'test' ? 4 : 12; // en pruebas, rápido

export const hashPassword = (password: string) => bcrypt.hash(password, BCRYPT_COST);
export const compararPassword = (password: string, hash: string) => bcrypt.compare(password, hash);
