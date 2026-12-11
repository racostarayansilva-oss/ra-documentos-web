import { describe, expect, it } from 'vitest';
import { aplicarMascara, mascaraCpf, mascaraTelefone } from './mascaras';
import { ajustarNiveis } from './pdf';

describe('máscaras', () => {
  it('CPF: formata e corta em 11 números', () => {
    expect(mascaraCpf('12345678901234')).toBe('123.456.789-01');
    expect(mascaraCpf('1234')).toBe('123.4');
  });
  it('telefone: celular e fixo', () => {
    expect(mascaraTelefone('11987654321')).toBe('(11) 98765-4321');
    expect(mascaraTelefone('1133334444')).toBe('(11) 3333-4444');
  });
  it('apagar o hífen apaga o número antes dele', () => {
    expect(aplicarMascara('123.456.789-01', '123.456.789-0', mascaraCpf)).toBe('123.456.789-0');
    expect(aplicarMascara('123.4', '123.', mascaraCpf)).toBe('123');
  });
});

describe('modo documento', () => {
  const pixels = (cinzas: number[]) => new Uint8ClampedArray(cinzas.flatMap((c) => [c, c, c, 255]));

  it('papel acinzentado vira branco e texto vira preto', () => {
    const img = pixels([...Array(50).fill(60), ...Array(50).fill(180)]);
    ajustarNiveis(img);
    expect(img[0]).toBe(0);
    expect(img[50 * 4]).toBe(255);
    expect(img[3]).toBe(255); // transparência intacta
  });

  it('imagem lisa não muda', () => {
    const img = pixels(Array(100).fill(120));
    ajustarNiveis(img);
    expect(img[0]).toBe(120);
  });
});
