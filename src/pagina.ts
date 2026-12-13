// Página escaneada: guarda a foto original e os ajustes. Cada edição refaz a página a partir da original,
// então dá para voltar atrás e editar de novo sem perder qualidade.
import { LADO_DETECCAO, acharFolha, aplicarFiltro, endireitar, giroDoTexto, type Cantos, type Filtro, type Pixels, type Ponto } from './folha';
import { carregarImagem, paraJpeg, type Item } from './pdf';

/** Mancha apagada com o dedo. Medidas de 0 a 1 na página cortada, antes de girar; raio em relação ao lado maior. */
export interface Traco { pontos: Ponto[]; raio: number }

export interface Edicao {
  original: Blob;
  /** Cantos da folha na foto original; null = a foto inteira. */
  cantos: Cantos | null;
  filtro: Filtro;
  /** Quartos de volta no sentido do relógio. */
  giro: number;
  tracos: Traco[];
}

const LADO_ORIGINAL = 2600; // limite da foto em alta, para não faltar memória no iPhone

export const edicaoDe = (i: Item): Edicao => i.edicao || { original: i.arquivo, cantos: null, filtro: 'original', giro: 0, tracos: [] };

export function novoCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

const contexto = (c: HTMLCanvasElement, ler = false) => {
  const x = c.getContext('2d', { willReadFrequently: ler });
  if (!x) throw new Error('O navegador não conseguiu preparar a página. Feche outros apps e tente de novo.');
  return x;
};

export function copiar(fonte: CanvasImageSource, w: number, h: number, limite = LADO_ORIGINAL): HTMLCanvasElement {
  const esc = Math.min(1, limite / Math.max(w, h));
  const c = novoCanvas(w * esc, h * esc);
  contexto(c).drawImage(fonte, 0, 0, c.width, c.height);
  return c;
}

const liberar = (c: HTMLCanvasElement) => { c.width = 0; c.height = 0; };

export async function abrirFoto(arquivo: Blob, limite?: number): Promise<HTMLCanvasElement> {
  const img = await carregarImagem(arquivo);
  return copiar(img, img.naturalWidth, img.naturalHeight, limite);
}

/** Cópia pequena da imagem, no tamanho usado para procurar a folha. */
export function miniatura(fonte: CanvasImageSource, w: number, h: number, rascunho: HTMLCanvasElement): { pixels: Pixels; escala: number } {
  const escala = LADO_DETECCAO / Math.max(w, h);
  rascunho.width = Math.round(w * escala);
  rascunho.height = Math.round(h * escala);
  const ctx = contexto(rascunho, true);
  ctx.drawImage(fonte, 0, 0, rascunho.width, rascunho.height);
  return { pixels: ctx.getImageData(0, 0, rascunho.width, rascunho.height), escala };
}

export const escalar = (c: Cantos, k: number) => c.map((p) => ({ x: p.x * k, y: p.y * k })) as Cantos;

export function detectar(fonte: CanvasImageSource, w: number, h: number): Cantos | null {
  const { pixels, escala } = miniatura(fonte, w, h, novoCanvas(1, 1));
  const c = acharFolha(pixels);
  return c && escalar(c, 1 / escala);
}

export const fotoInteira = (w: number, h: number): Cantos => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];

/** Cobre o traço com a cor do papel em volta dele. */
function apagar(ctx: CanvasRenderingContext2D, t: Traco, w: number, h: number) {
  const raio = t.raio * Math.max(w, h);
  const pts = t.pontos.map((p) => ({ x: p.x * w, y: p.y * h }));
  const { data } = ctx.getImageData(0, 0, w, h);
  const amostras: number[][] = [];
  for (const p of pts) {
    for (let a = 0; a < 12; a++) {
      const x = Math.round(p.x + Math.cos((a * Math.PI) / 6) * raio * 1.4), y = Math.round(p.y + Math.sin((a * Math.PI) / 6) * raio * 1.4);
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const i = (y * w + x) * 4;
      amostras.push([data[i], data[i + 1], data[i + 2]]);
    }
  }
  // O papel é mais claro que o texto: usa o terço mais claro da vizinhança
  amostras.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]);
  const cor = amostras[Math.floor(amostras.length * 0.7)] || [255, 255, 255];
  ctx.fillStyle = ctx.strokeStyle = `rgb(${cor.join(',')})`;
  ctx.lineWidth = raio * 2;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(pts[0].x, pts[0].y, raio, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.stroke();
}

function girar(c: HTMLCanvasElement, giro: number): HTMLCanvasElement {
  const g = ((giro % 4) + 4) % 4;
  if (!g) return c;
  const r = g % 2 ? novoCanvas(c.height, c.width) : novoCanvas(c.width, c.height);
  const ctx = contexto(r);
  ctx.translate(r.width / 2, r.height / 2);
  ctx.rotate((g * Math.PI) / 2);
  ctx.drawImage(c, -c.width / 2, -c.height / 2);
  liberar(c);
  return r;
}

/** Ponto da tela (página já girada, 0 a 1) para a página antes de girar. */
export function antesDeGirar(p: Ponto, giro: number): Ponto {
  switch (((giro % 4) + 4) % 4) {
    case 1: return { x: p.y, y: 1 - p.x };
    case 2: return { x: 1 - p.x, y: 1 - p.y };
    case 3: return { x: 1 - p.y, y: p.x };
    default: return p;
  }
}

/** Refaz a página a partir da foto original. Com `acharGiro`, põe em pé a página com o texto deitado. */
async function montar(foto: HTMLCanvasElement, e: Omit<Edicao, 'original'>, acharGiro: boolean): Promise<{ arquivo: Blob; giro: number }> {
  let c: HTMLCanvasElement;
  if (e.cantos) {
    const p = endireitar(contexto(foto).getImageData(0, 0, foto.width, foto.height), e.cantos);
    c = novoCanvas(p.width, p.height);
    const ctx = contexto(c, true);
    const dados = ctx.createImageData(p.width, p.height);
    dados.data.set(p.data);
    ctx.putImageData(dados, 0, 0);
  } else {
    c = copiar(foto, foto.width, foto.height, 1700);
  }
  const ctx = contexto(c, true);
  if (e.filtro !== 'original') {
    const dados = ctx.getImageData(0, 0, c.width, c.height);
    aplicarFiltro(dados, e.filtro);
    ctx.putImageData(dados, 0, 0);
  }
  const giro = acharGiro ? giroDoTexto(ctx.getImageData(0, 0, c.width, c.height)) : e.giro;
  for (const t of e.tracos) apagar(ctx, t, c.width, c.height);
  return { arquivo: await paraJpeg(girar(c, giro)), giro };
}

/** Nova página a partir da foto em alta (câmera ou galeria). */
export async function criarPagina(foto: HTMLCanvasElement, cantos: Cantos | null): Promise<Pick<Item, 'arquivo' | 'edicao'>> {
  const e: Omit<Edicao, 'original'> = { cantos, filtro: 'auto', giro: 0, tracos: [] };
  const r = await montar(foto, e, true);
  return { arquivo: r.arquivo, edicao: { ...e, giro: r.giro, original: await paraJpeg(foto, 0.88) } };
}

export async function refazerPagina(e: Edicao): Promise<Pick<Item, 'arquivo' | 'edicao'>> {
  const foto = await abrirFoto(e.original);
  const r = await montar(foto, e, false);
  liberar(foto);
  return { arquivo: r.arquivo, edicao: e };
}
