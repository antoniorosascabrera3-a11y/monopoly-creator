import { describe, it, expect } from 'vitest';
import { findProfanity } from '../supabase/functions/_shared/profanity.ts';

describe('filtro de groserías en español', () => {
  it('bloquea groserías suaves y fuertes, con variantes', () => {
    for (const t of ['pito', 'Eres un PITO', 'caca', 'cacas jaja', 'qué mierda', 'p1t0', 'm13rd@', 'puuuuto', 'p i t o', 'p.i.t.o', 'pendejo', 'chingatumadre', 'hijo de puta', 'ctm', 'pitos', 'putita', 'cabrón', 'coño'])
      expect(findProfanity(t), t).not.toBeNull();
  });
  it('no bloquea palabras normales (sin falsos positivos)', () => {
    for (const t of ['computadora', 'disputa', 'reputación', 'escupo', 'hola, ¿jugamos?', 'compro la Avenida Báltica', 'pitazo del árbitro?', 'Maricela', 'Pitágoras', 'cacahuate', 'pedir', 'impedido', 'concurso', 'peón', 'estación'])
      expect(findProfanity(t), t).toBeNull();
  });
  it('acepta palabras extra del admin', () => {
    expect(findProfanity('eres un tontolón')).toBeNull();
    expect(findProfanity('eres un tontolón', ['tontolon'])).not.toBeNull();
  });
});
