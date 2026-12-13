import { describe, expect, it } from 'vitest';
import { aplicarMascara, mascaraCpf, mascaraTelefone } from './mascaras';
import { ajustarNiveis } from './pdf';
import { CapturaAutomatica } from './captura';
import { antesDeGirar } from './pagina';
import { acharFolha, aplicarFiltro, areaConvexa, clarearPapel, endireitar, type Cantos, type Pixels } from './folha';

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

describe('scanner', () => {
  const folha: Cantos = [{ x: 45, y: 40 }, { x: 150, y: 52 }, { x: 160, y: 215 }, { x: 30, y: 205 }];
  /** Cena com uma folha torta sobre a mesa, com linhas de "texto" e ruído. */
  const cena = (mesa: number, papel: number, comFolha = true): Pixels => {
    const width = 192, height = 256, data = new Uint8ClampedArray(width * height * 4);
    let s = 7;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const dentro = comFolha && folha.every((a, i) => {
        const b = folha[(i + 1) % 4];
        return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= 0;
      });
      const texto = dentro && x > 60 && x < 135 && y > 75 && y < 185 && y % 10 < 3 && x % 7 < 5;
      s = (s * 16807) % 2147483647;
      const v = (texto ? 70 : dentro ? papel : mesa) + (s % 9) - 4;
      data.set([v, v, v, 255], (y * width + x) * 4);
    }
    return { data, width, height };
  };

  it.each([[60, 220], [165, 215]])('acha a folha (mesa %i, papel %i)', (mesa, papel) => {
    const c = acharFolha(cena(mesa, papel));
    expect(c).not.toBeNull();
    c!.forEach((p, i) => expect(Math.hypot(p.x - folha[i].x, p.y - folha[i].y)).toBeLessThan(2.5));
  });

  it('sem folha, não inventa uma', () => {
    expect(acharFolha(cena(120, 0, false))).toBeNull();
  });

  it('corta só a folha e deixa o papel branco', () => {
    const r = endireitar(cena(60, 200), folha);
    expect(r.height).toBeGreaterThan(r.width);
    clarearPapel(r);
    for (const [x, y] of [[5, 5], [r.width - 6, 5], [r.width - 6, r.height - 6], [5, r.height - 6]]) {
      expect(r.data[(y * r.width + x) * 4]).toBeGreaterThan(225);
    }
  });

  it('captura automática: dispara parada, uma vez por folha', () => {
    const a = new CapturaAutomatica(), com = cena(60, 220), sem = cena(60, 0, false);
    expect(a.avaliar(com, folha, 0).disparar).toBe(false);
    expect(a.avaliar(com, folha, 500).disparar).toBe(false);
    expect(a.avaliar(com, folha, 1000).disparar).toBe(true);
    a.capturou(com, folha);
    for (let t = 1100; t < 5000; t += 130) expect(a.avaliar(com, folha, t)).toMatchObject({ disparar: false, aviso: 'proxima' });
    // Tirou a folha e pôs a mesma de volta: avisa, sem escanear de novo
    a.avaliar(sem, null, 5000);
    a.avaliar(com, folha, 5100);
    expect(a.avaliar(com, folha, 6500)).toMatchObject({ disparar: false, aviso: 'repetida' });
  });

  it('captura automática: folha em movimento ou cortada não dispara', () => {
    const a = new CapturaAutomatica(), img = cena(60, 220);
    for (let i = 0; i < 12; i++) {
      const c = folha.map((p) => ({ x: p.x + (i % 2) * 9, y: p.y })) as Cantos;
      expect(a.avaliar(img, c, i * 300).disparar).toBe(false);
    }
    const fora = folha.map((p) => ({ x: p.x, y: p.y === 40 ? 0 : p.y })) as Cantos;
    expect(a.avaliar(img, fora, 9999).aviso).toBe('cortada');
  });

  it('filtro preto e branco: só sobra papel branco e tinta preta', () => {
    const r = endireitar(cena(60, 200), folha);
    aplicarFiltro(r, 'pb');
    let meio = 0;
    for (let i = 0; i < r.data.length; i += 4) if (r.data[i] > 40 && r.data[i] < 215) meio++;
    expect(meio / (r.width * r.height)).toBeLessThan(0.1);
  });

  it('girar: quatro voltas passam pelos cantos certos', () => {
    const p = { x: 0.2, y: 0.1 };
    expect(antesDeGirar({ x: 0.9, y: 0.2 }, 1)).toEqual({ x: 0.2, y: expect.closeTo(0.1) });
    expect(antesDeGirar({ x: 0.8, y: 0.9 }, 2)).toEqual({ x: expect.closeTo(0.2), y: expect.closeTo(0.1) });
    expect(antesDeGirar({ x: 0.1, y: 0.8 }, 3)).toEqual({ x: expect.closeTo(0.2), y: 0.1 });
    expect(antesDeGirar(p, 0)).toEqual(p);
  });

  it('cantos cruzados não valem', () => {
    expect(areaConvexa(folha)).toBeGreaterThan(0);
    expect(areaConvexa([folha[1], folha[0], folha[2], folha[3]])).toBe(0);
  });
});
