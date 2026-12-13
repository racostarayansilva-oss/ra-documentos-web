// Scanner de documentos em TypeScript puro: acha as bordas da folha, corta, endireita e clareia o papel.
// Sem bibliotecas nem WebAssembly: o servidor só permite scripts do próprio site.
import { ajustarNiveis } from './pdf';

export interface Ponto { x: number; y: number }
/** Cantos da folha, nesta ordem: superior esquerdo, superior direito, inferior direito, inferior esquerdo. */
export type Cantos = [Ponto, Ponto, Ponto, Ponto];
export interface Pixels { data: Uint8ClampedArray; width: number; height: number }

/** Tamanho (lado maior) da imagem usada para procurar as bordas. */
export const LADO_DETECCAO = 256;
const LADO_SAIDA = 1700;

const dist = (a: Ponto, b: Ponto) => Math.hypot(a.x - b.x, a.y - b.y);

/** Área do quadrilátero se ele for convexo e estiver na ordem certa; senão, 0. */
export function areaConvexa(c: Cantos): number {
  let soma = 0;
  for (let i = 0; i < 4; i++) {
    const a = c[i], b = c[(i + 1) % 4], d = c[(i + 2) % 4];
    if ((b.x - a.x) * (d.y - b.y) - (b.y - a.y) * (d.x - b.x) <= 0) return 0;
    soma += a.x * b.y - b.x * a.y;
  }
  return soma / 2;
}

interface Reta { cos: number; sen: number; rho: number }

function cruzar(a: Reta, b: Reta): Ponto | null {
  const det = a.cos * b.sen - a.sen * b.cos;
  if (Math.abs(det) < 0.3) return null;
  return { x: (a.rho * b.sen - b.rho * a.sen) / det, y: (a.cos * b.rho - b.cos * a.rho) / det };
}

/**
 * Procura a folha: acha os contornos (Sobel), as retas mais fortes (Hough) e escolhe, entre as combinações de
 * duas retas "em pé" e duas "deitadas", o maior quadrilátero cujos lados têm contorno de verdade na imagem.
 * Espera uma imagem pequena (LADO_DETECCAO). Devolve null quando não encontra.
 */
export function acharFolha({ data, width: w, height: h }: Pixels): Cantos | null {
  const n = w * h;
  const gx = new Float32Array(n), gy = new Float32Array(n), forca = new Float32Array(n);
  // Contorno em cada canal de cor, valendo o mais forte: a folha branca aparece até em mesa clara de outra cor
  for (let canal = 0; canal < 3; canal++) {
    let cor = new Float32Array(n);
    for (let i = 0; i < n; i++) cor[i] = data[i * 4 + canal];
    for (let vez = 0; vez < 2; vez++) {
      const s = cor.slice();
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          s[i] = (cor[i - w - 1] + cor[i - w] + cor[i - w + 1] + cor[i - 1] + cor[i] + cor[i + 1]
            + cor[i + w - 1] + cor[i + w] + cor[i + w + 1]) / 9;
        }
      }
      cor = s;
    }
    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        const i = y * w + x;
        const a = cor[i - w - 1], b = cor[i - w], c = cor[i - w + 1], d = cor[i - 1], e = cor[i + 1];
        const f = cor[i + w - 1], g = cor[i + w], k = cor[i + w + 1];
        const sx = (c + 2 * e + k - a - 2 * d - f) / 4, sy = (f + 2 * g + k - a - 2 * b - c) / 4;
        const m = Math.hypot(sx, sy);
        if (m > forca[i]) { forca[i] = m; gx[i] = sx; gy[i] = sy; }
      }
    }
  }
  const hist = new Uint32Array(512);
  for (let i = 0; i < n; i++) hist[Math.min(511, Math.round(forca[i]))]++;
  let limite = 511;
  for (let soma = 0; limite > 0 && soma + hist[limite] < n * 0.2; limite--) soma += hist[limite];
  limite = Math.max(5, limite);

  // Hough: ângulo da normal entre -45° e 135° (passo de 1,5°). Até 45° a reta está em pé; depois, deitada.
  const PASSO = 1.5, ANGULOS = 120;
  const cos = new Float32Array(ANGULOS), sen = new Float32Array(ANGULOS);
  for (let t = 0; t < ANGULOS; t++) {
    const r = ((t * PASSO - 45) * Math.PI) / 180;
    cos[t] = Math.cos(r);
    sen[t] = Math.sin(r);
  }
  const diag = Math.ceil(Math.hypot(w, h)), faixa = 2 * diag + 1;
  const votos = new Float32Array(ANGULOS * faixa);
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      if (forca[i] < limite) continue;
      let ang = (Math.atan2(gy[i], gx[i]) * 180) / Math.PI;
      while (ang < -45) ang += 180;
      while (ang >= 135) ang -= 180;
      const t0 = Math.round((ang + 45) / PASSO);
      const peso = Math.min(forca[i], limite * 3) / limite;
      for (let t = Math.max(0, t0 - 2); t <= Math.min(ANGULOS - 1, t0 + 2); t++) {
        votos[t * faixa + Math.round(x * cos[t] + y * sen[t]) + diag] += peso;
      }
    }
  }
  const picos = (de: number, ate: number): Reta[] => {
    const retas: Reta[] = [];
    const minimo = Math.min(w, h) * 0.2;
    while (retas.length < 10) {
      let melhor = minimo, mt = -1, mr = 0;
      for (let t = de; t < ate; t++) {
        for (let r = 0; r < faixa; r++) {
          if (votos[t * faixa + r] > melhor) { melhor = votos[t * faixa + r]; mt = t; mr = r; }
        }
      }
      if (mt < 0) break;
      retas.push({ cos: cos[mt], sen: sen[mt], rho: mr - diag });
      for (let t = Math.max(de, mt - 5); t <= Math.min(ate - 1, mt + 5); t++) {
        votos.fill(0, t * faixa + Math.max(0, mr - 6), t * faixa + Math.min(faixa, mr + 7));
      }
    }
    return retas;
  };
  const emPe = picos(0, ANGULOS / 2);
  const deitadas = picos(ANGULOS / 2, ANGULOS);

  /** Quanto do lado tem contorno na direção certa (0 a 1) e quanto dele é mais claro do lado de dentro. */
  const lado = (a: Ponto, b: Ponto) => {
    const c = dist(a, b), nx = -(b.y - a.y) / c, ny = (b.x - a.x) / c; // normal para dentro
    const AMOSTRAS = 40;
    let com = 0, claro = 0;
    for (let k = 0; k < AMOSTRAS; k++) {
      const p = (k + 0.5) / AMOSTRAS;
      for (let o = -2; o <= 2; o++) {
        const x = Math.round(a.x + (b.x - a.x) * p + nx * o), y = Math.round(a.y + (b.y - a.y) * p + ny * o);
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const i = y * w + x;
        const proj = gx[i] * nx + gy[i] * ny;
        if (forca[i] >= limite && Math.abs(proj) > 0.88 * forca[i]) { com++; if (proj > 0) claro++; break; }
      }
    }
    return { com: com / AMOSTRAS, claro: claro / AMOSTRAS };
  };

  let melhor: Cantos | null = null, nota = 0;
  const folga = Math.max(w, h) * 0.03;
  const noMeio = (r: Reta) => (r.rho - (h / 2) * r.sen) / r.cos;
  const naAltura = (r: Reta) => (r.rho - (w / 2) * r.cos) / r.sen;
  emPe.sort((a, b) => noMeio(a) - noMeio(b));
  deitadas.sort((a, b) => naAltura(a) - naAltura(b));
  for (let a = 0; a < emPe.length; a++) for (let b = a + 1; b < emPe.length; b++) {
    for (let c = 0; c < deitadas.length; c++) for (let d = c + 1; d < deitadas.length; d++) {
      const pts = [cruzar(emPe[a], deitadas[c]), cruzar(emPe[b], deitadas[c]), cruzar(emPe[b], deitadas[d]), cruzar(emPe[a], deitadas[d])];
      if (pts.some((p) => !p || p.x < -folga || p.y < -folga || p.x > w + folga || p.y > h + folga)) continue;
      const q = pts as Cantos;
      const area = areaConvexa(q) / n;
      if (area < 0.12) continue;
      const l = q.map((p, i) => dist(p, q[(i + 1) % 4]));
      if (Math.min(l[0], l[2]) < 0.45 * Math.max(l[0], l[2]) || Math.min(l[1], l[3]) < 0.45 * Math.max(l[1], l[3])) continue;
      const s = q.map((p, i) => lado(p, q[(i + 1) % 4]));
      if (s.some((x) => x.com < 0.5)) continue;
      const media = s.reduce((t, x) => t + x.com, 0) / 4;
      if (media < 0.7) continue;
      const v = media + 0.5 * Math.sqrt(area) + 0.25 * (s.reduce((t, x) => t + x.claro, 0) / 4);
      if (v > nota) { nota = v; melhor = q; }
    }
  }
  if (!melhor) return null;

  /** Encosta o lado na borda de verdade: mede o ponto de maior contraste ao longo dele e passa uma reta por esses pontos. */
  const encostar = (a: Ponto, b: Ponto): Reta | null => {
    const c = dist(a, b), nx = -(b.y - a.y) / c, ny = (b.x - a.x) / c;
    const ALCANCE = 7;
    const proj = (x: number, y: number) => {
      const xi = Math.round(x), yi = Math.round(y);
      return xi < 0 || yi < 0 || xi >= w || yi >= h ? 0 : gx[yi * w + xi] * nx + gy[yi * w + xi] * ny;
    };
    const sinal = lado(a, b).claro >= lado(a, b).com / 2 ? 1 : -1;
    let pts: Ponto[] = [];
    for (let k = 0; k < 60; k++) {
      const p = 0.06 + (0.88 * k) / 59, bx = a.x + (b.x - a.x) * p, by = a.y + (b.y - a.y) * p;
      let maior = limite, desvio = NaN;
      for (let o = -ALCANCE; o <= ALCANCE; o += 0.5) {
        const v = sinal * proj(bx + nx * o, by + ny * o);
        if (v > maior) { maior = v; desvio = o; }
      }
      if (!Number.isNaN(desvio)) pts.push({ x: bx + nx * desvio, y: by + ny * desvio });
    }
    let r: Reta | null = null;
    for (let vez = 0; vez < 4 && pts.length >= 20; vez++) {
      const mx = pts.reduce((t, p) => t + p.x, 0) / pts.length, my = pts.reduce((t, p) => t + p.y, 0) / pts.length;
      let xx = 0, yy = 0, xy = 0;
      for (const p of pts) { xx += (p.x - mx) ** 2; yy += (p.y - my) ** 2; xy += (p.x - mx) * (p.y - my); }
      const dir = Math.atan2(2 * xy, xx - yy) / 2;
      const reta = { cos: -Math.sin(dir), sen: Math.cos(dir), rho: -Math.sin(dir) * mx + Math.cos(dir) * my };
      r = reta;
      const erro = (p: Ponto) => Math.abs(p.x * reta.cos + p.y * reta.sen - reta.rho);
      const meio = pts.map(erro).sort((p, q) => p - q)[pts.length >> 1];
      pts = pts.filter((p) => erro(p) <= Math.max(0.7, meio * 2.5)); // tira os pontos que pegaram texto ou sombra
    }
    return r;
  };
  for (let vez = 0; vez < 2; vez++) {
    const q: Cantos = melhor;
    const r = q.map((p, i) => encostar(p, q[(i + 1) % 4]));
    const novo = r.map((reta, i) => { const antes = r[(i + 3) % 4]; return reta && antes && cruzar(antes, reta); });
    if (novo.some((p, i) => !p || dist(p, q[i]) > 14) || !areaConvexa(novo as Cantos)) break;
    melhor = novo as Cantos;
  }
  // Entra um fio (0,8%) para dentro do papel: não sobra a linha escura da mesa na borda
  const cx = melhor.reduce((t, p) => t + p.x, 0) / 4, cy = melhor.reduce((t, p) => t + p.y, 0) / 4;
  return melhor.map((p) => ({
    x: Math.min(w, Math.max(0, p.x + (cx - p.x) * 0.008)),
    y: Math.min(h, Math.max(0, p.y + (cy - p.y) * 0.008)),
  })) as Cantos;
}

/** Transformação de perspectiva que leva o retângulo 0,0–w,h aos quatro cantos da folha na foto. */
function perspectiva(w: number, h: number, c: Cantos): number[] {
  const de: Ponto[] = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  const m: number[][] = [];
  de.forEach((p, i) => {
    m.push([p.x, p.y, 1, 0, 0, 0, -p.x * c[i].x, -p.y * c[i].x, c[i].x]);
    m.push([0, 0, 0, p.x, p.y, 1, -p.x * c[i].y, -p.y * c[i].y, c[i].y]);
  });
  for (let i = 0; i < 8; i++) {
    let piv = i;
    for (let r = i + 1; r < 8; r++) if (Math.abs(m[r][i]) > Math.abs(m[piv][i])) piv = r;
    [m[i], m[piv]] = [m[piv], m[i]];
    for (let r = 0; r < 8; r++) {
      if (r === i) continue;
      const k = m[r][i] / m[i][i];
      for (let j = i; j < 9; j++) m[r][j] -= k * m[i][j];
    }
  }
  return m.map((linha, i) => linha[8] / linha[i]);
}

/**
 * Proporção real (largura/altura) da folha, descontando a inclinação da câmera, que "achata" o papel na foto.
 * Usa a distância focal típica das câmeras de celular.
 */
function proporcao(c: Cantos, fw: number, fh: number): number {
  const f = Math.max(fw, fh) * 0.85;
  const v = c.map((p) => [(p.x - fw / 2) / f, (p.y - fh / 2) / f, 1]);
  const [se, sd, id, ie] = v;
  const misto = (a: number[], b: number[], d: number[]) =>
    (a[1] * b[2] - a[2] * b[1]) * d[0] + (a[2] * b[0] - a[0] * b[2]) * d[1] + (a[0] * b[1] - a[1] * b[0]) * d[2];
  const k2 = misto(se, id, ie) / misto(sd, id, ie), k3 = misto(se, id, sd) / misto(ie, id, sd);
  const larg = Math.hypot(...sd.map((x, i) => k2 * x - se[i]));
  const alt = Math.hypot(...ie.map((x, i) => k3 * x - se[i]));
  return larg / alt;
}

/** Corta a folha pelos cantos e a deixa reta. Se a proporção for perto de A4, sai em A4. */
export function endireitar(foto: Pixels, c: Cantos): Pixels {
  let w = Math.max(dist(c[0], c[1]), dist(c[3], c[2]));
  let h = Math.max(dist(c[0], c[3]), dist(c[1], c[2]));
  let prop = proporcao(c, foto.width, foto.height);
  if (!(prop > 0.1 && prop < 10)) prop = w / h;
  if (Math.abs(prop * Math.SQRT2 - 1) < 0.12) prop = Math.SQRT1_2;
  else if (Math.abs(prop / Math.SQRT2 - 1) < 0.12) prop = Math.SQRT2;
  if (w / h < prop) w = h * prop; else h = w / prop; // só estica o lado achatado: não perde nitidez
  const esc = Math.min(1, LADO_SAIDA / Math.max(w, h));
  w = Math.max(1, Math.round(w * esc));
  h = Math.max(1, Math.round(h * esc));
  const t = perspectiva(w, h, c);
  const { data: o, width: fw, height: fh } = foto;
  const s = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, j = 0; y < h; y++) {
    for (let x = 0; x < w; x++, j += 4) {
      const px = x + 0.5, py = y + 0.5;
      const z = t[6] * px + t[7] * py + 1;
      const fx = Math.min(fw - 1, Math.max(0, (t[0] * px + t[1] * py + t[2]) / z - 0.5));
      const fy = Math.min(fh - 1, Math.max(0, (t[3] * px + t[4] * py + t[5]) / z - 0.5));
      const x0 = fx | 0, y0 = fy | 0, ax = fx - x0, ay = fy - y0;
      const i = (y0 * fw + x0) * 4;
      const dx = x0 + 1 < fw ? 4 : 0, dy = y0 + 1 < fh ? fw * 4 : 0;
      for (let k = 0; k < 3; k++) {
        s[j + k] = (o[i + k] * (1 - ax) + o[i + dx + k] * ax) * (1 - ay)
          + (o[i + dy + k] * (1 - ax) + o[i + dx + dy + k] * ax) * ay;
      }
      s[j + 3] = 255;
    }
  }
  return { data: s, width: w, height: h };
}

/** Tira sombras: mede a cor do papel em cada região e clareia até o branco. Depois reforça o contraste. */
export function clarearPapel({ data, width: w, height: h }: Pixels): void {
  const lado = Math.max(16, Math.round(Math.max(w, h) / 24));
  const cols = Math.ceil(w / lado), lins = Math.ceil(h / lado);
  let papel = new Float32Array(cols * lins);
  for (let l = 0; l < lins; l++) for (let c = 0; c < cols; c++) {
    const hist = new Uint32Array(256);
    let total = 0;
    for (let y = l * lado; y < Math.min(h, (l + 1) * lado); y += 2) {
      for (let x = c * lado; x < Math.min(w, (c + 1) * lado); x += 2) {
        const i = (y * w + x) * 4;
        hist[(data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8]++;
        total++;
      }
    }
    let v = 255;
    for (let soma = 0; v > 0 && soma + hist[v] < total * 0.15; v--) soma += hist[v];
    papel[l * cols + c] = v;
  }
  // Fotos e carimbos escuros não são papel: nessas regiões vale no mínimo 55% do papel típico da página
  const tipico = [...papel].sort((a, b) => a - b)[Math.floor(papel.length * 0.75)];
  papel = papel.map((v) => Math.max(v, tipico * 0.55, 40));
  const suave = papel.map((_, i) => {
    const l = Math.floor(i / cols), c = i % cols;
    let soma = 0, q = 0;
    for (let a = Math.max(0, l - 1); a <= Math.min(lins - 1, l + 1); a++) {
      for (let b = Math.max(0, c - 1); b <= Math.min(cols - 1, c + 1); b++) { soma += papel[a * cols + b]; q++; }
    }
    return soma / q;
  });
  for (let y = 0; y < h; y++) {
    const gy = Math.min(lins - 1, Math.max(0, y / lado - 0.5)), l0 = gy | 0, l1 = Math.min(lins - 1, l0 + 1), ay = gy - l0;
    for (let x = 0; x < w; x++) {
      const gx = Math.min(cols - 1, Math.max(0, x / lado - 0.5)), c0 = gx | 0, c1 = Math.min(cols - 1, c0 + 1), ax = gx - c0;
      const fundo = (suave[l0 * cols + c0] * (1 - ax) + suave[l0 * cols + c1] * ax) * (1 - ay)
        + (suave[l1 * cols + c0] * (1 - ax) + suave[l1 * cols + c1] * ax) * ay;
      const ganho = 240 / fundo, i = (y * w + x) * 4;
      data[i] *= ganho;
      data[i + 1] *= ganho;
      data[i + 2] *= ganho;
    }
  }
  // Tira o tom amarelado da luz: deixa o papel neutro, com limite para não descolorir papel colorido
  const soma = [0, 0, 0];
  let claros = 0;
  for (let i = 0; i < data.length; i += 16) {
    if (luz(data, i) > 200) { for (let k = 0; k < 3; k++) soma[k] += data[i + k]; claros++; }
  }
  if (claros) {
    const alvo = Math.max(...soma);
    const ganho = soma.map((s) => Math.min(1.15, alvo / s));
    for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 3; k++) data[i + k] *= ganho[k];
  }
  ajustarNiveis(data);
}

const luz = (d: Uint8ClampedArray, i: number) => (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;

export type Filtro = 'auto' | 'original' | 'cinza' | 'pb';

export function aplicarFiltro(p: Pixels, filtro: Filtro): void {
  if (filtro === 'original') return;
  clarearPapel(p);
  if (filtro === 'auto') return;
  const { data } = p;
  for (let i = 0; i < data.length; i += 4) {
    const v = luz(data, i);
    data[i] = data[i + 1] = data[i + 2] = filtro === 'pb' ? ((v - 120) * 255) / 70 : v;
  }
}

/**
 * Página com as linhas de texto deitadas: quantos quartos de volta (1 ou 3) para ficar em pé. 0 = já está em pé,
 * ou não há texto suficiente para ter certeza. O lado certo sai das letras: há mais hastes para cima (b, d, l, t)
 * e maiúsculas do que para baixo (p, q, g).
 */
export function giroDoTexto(p: Pixels): number {
  const { data, width: w, height: h } = p;
  const x0 = Math.round(w * 0.05), x1 = Math.round(w * 0.95), y0 = Math.round(h * 0.05), y1 = Math.round(h * 0.95);
  const lins = new Float32Array(y1 - y0), cols = new Float32Array(x1 - x0);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (luz(data, (y * w + x) * 4) < 120) { lins[y - y0]++; cols[x - x0]++; }
  }
  const tinta = lins.reduce((t, v) => t + v, 0);
  if (tinta < (x1 - x0) * (y1 - y0) * 0.004) return 0;
  // Texto em linhas alterna tinta e branco: o perfil na direção das linhas oscila muito mais
  const oscila = (v: Float32Array) => {
    let s = 0;
    for (let i = 4; i < v.length; i++) s += (v[i] - v[i - 4]) ** 2;
    return s * v.length;
  };
  if (oscila(cols) < 2.5 * oscila(lins)) return 0;
  let antes = 0, depois = 0;
  for (let i = 0; i < cols.length;) {
    if (cols[i] < 1) { i++; continue; }
    let f = i, pico = 0;
    while (f < cols.length && cols[f] >= 1) pico = Math.max(pico, cols[f++]);
    let a = i, b = f - 1;
    while (cols[a] < pico * 0.5) a++;
    while (cols[b] < pico * 0.5) b--;
    for (let k = i; k < a; k++) antes += cols[k];
    for (let k = b + 1; k < f; k++) depois += cols[k];
    i = f;
  }
  return antes >= depois ? 1 : 3;
}
