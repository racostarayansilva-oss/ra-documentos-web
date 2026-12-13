// Captura automática do scanner: dispara sozinha quando a folha está inteira e parada, uma vez por folha.
import { areaConvexa, type Cantos, type Pixels } from './folha';

export type Aviso = 'procurando' | 'escuro' | 'longe' | 'cortada' | 'firme' | 'proxima' | 'repetida';
export interface Leitura { aviso: Aviso; progresso: number; disparar: boolean }

const TEMPO_PARADA = 900; // ms com a folha parada antes de disparar
const GRADE = 24;

const brilho = (p: Pixels, x: number, y: number) => {
  const i = (Math.min(p.height - 1, Math.max(0, Math.round(y))) * p.width + Math.min(p.width - 1, Math.max(0, Math.round(x)))) * 4;
  return p.data[i] * 0.3 + p.data[i + 1] * 0.59 + p.data[i + 2] * 0.11;
};

/** Resumo do quadro inteiro: serve para perceber que a cena mudou (a mão trocando a folha). */
function resumoCena(p: Pixels): Float32Array {
  const r = new Float32Array(256);
  for (let i = 0; i < 256; i++) r[i] = brilho(p, (((i % 16) + 0.5) / 16) * p.width, ((Math.floor(i / 16) + 0.5) / 16) * p.height);
  return r;
}

/** Resumo do conteúdo da folha (já sem a posição dela): serve para não escanear a mesma página duas vezes. */
function resumoFolha(p: Pixels, c: Cantos): Float32Array {
  const r = new Float32Array(GRADE * GRADE);
  for (let i = 0; i < r.length; i++) {
    const u = 0.06 + (0.88 * (i % GRADE)) / (GRADE - 1), v = 0.06 + (0.88 * Math.floor(i / GRADE)) / (GRADE - 1);
    const em = (k: 'x' | 'y') => (c[0][k] * (1 - u) + c[1][k] * u) * (1 - v) + (c[3][k] * (1 - u) + c[2][k] * u) * v;
    r[i] = brilho(p, em('x'), em('y'));
  }
  return r;
}

/** Semelhança entre dois resumos, de -1 a 1, sem depender da luz. */
function semelhanca(a: Float32Array, b: Float32Array): number {
  const media = (v: Float32Array) => v.reduce((t, x) => t + x, 0) / v.length;
  const ma = media(a), mb = media(b);
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { ab += (a[i] - ma) * (b[i] - mb); aa += (a[i] - ma) ** 2; bb += (b[i] - mb) ** 2; }
  return ab / Math.sqrt(aa * bb || 1);
}

export class CapturaAutomatica {
  private base: Cantos | null = null;
  private desde = 0;
  private perdida = 0;
  private cena: Float32Array | null = null; // cena da última captura: enquanto não mudar, não dispara de novo
  private pagina: Float32Array | null = null;

  /** Avisa que uma página foi escaneada (no automático ou no botão). */
  capturou(p: Pixels, c: Cantos | null) {
    this.cena = resumoCena(p);
    this.pagina = c && resumoFolha(p, c);
    this.base = null;
    this.perdida = 0;
  }

  avaliar(p: Pixels, c: Cantos | null, agora: number): Leitura {
    const parar = (aviso: Aviso): Leitura => { this.base = null; return { aviso, progresso: 0, disparar: false }; };
    const cena = resumoCena(p);
    if (this.cena) {
      this.perdida = c ? 0 : this.perdida + 1;
      let dif = 0;
      for (let i = 0; i < cena.length; i++) dif += Math.abs(cena[i] - this.cena[i]) / cena.length;
      if (dif < 14 && this.perdida < 4) return parar('proxima');
      this.cena = null;
    }
    if (!c) return parar(cena.reduce((t, x) => t + x, 0) / cena.length < 40 ? 'escuro' : 'procurando');
    const maior = Math.max(p.width, p.height), margem = maior * 0.012;
    if (c.some((k) => k.x < margem || k.y < margem || k.x > p.width - margem || k.y > p.height - margem)) return parar('cortada');
    if (areaConvexa(c) < p.width * p.height * 0.2) return parar('longe');
    const base = this.base;
    if (!base || c.some((k, i) => Math.hypot(k.x - base[i].x, k.y - base[i].y) > maior * 0.02)) {
      this.base = c;
      this.desde = agora;
      return { aviso: 'firme', progresso: 0, disparar: false };
    }
    const progresso = Math.min(1, (agora - this.desde) / TEMPO_PARADA);
    if (progresso >= 1 && this.pagina && semelhanca(this.pagina, resumoFolha(p, c)) > 0.95) {
      return { aviso: 'repetida', progresso: 0, disparar: false };
    }
    return { aviso: 'firme', progresso, disparar: progresso >= 1 };
  }
}

/** Nitidez da imagem (variação do Laplaciano): quanto maior, menos tremida. */
export function nitidez({ data, width: w, height: h }: Pixels): number {
  let soma = 0, quad = 0, n = 0;
  const g = (i: number) => data[i * 4 + 1];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, v = 4 * g(i) - g(i - 1) - g(i + 1) - g(i - w) - g(i + w);
    soma += v; quad += v * v; n++;
  }
  return quad / n - (soma / n) ** 2;
}
