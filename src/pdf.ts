// Fotos e PDFs do envio: reduz as fotos no próprio iPhone e junta tudo, na ordem da lista, num PDF só
// (é o arquivo que vai para o servidor, igual ao app Android).
import type { Edicao } from './pagina';

// A biblioteca de PDF (~500 KB) só é baixada quando precisa: o app abre mais rápido no 4G.
const pdfLib = () => import('pdf-lib');

export interface Item {
  id: string;
  tipo: 'foto' | 'pdf';
  arquivo: Blob;
  nome: string;
  paginas: number;
  /** Foto original e ajustes, para editar a página de novo. Não vai no envio. */
  edicao?: Edicao;
}

const A4 = { largura: 595.28, altura: 841.89 };
const LADO_MAXIMO = 1700;

export function carregarImagem(arquivo: Blob): Promise<HTMLImageElement> {
  return new Promise((resolver, falhar) => {
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolver(img); };
    img.onerror = () => { URL.revokeObjectURL(url); falhar(new Error('Não foi possível abrir a foto. Tente outra.')); };
    img.src = url;
  });
}

/**
 * Modo "documento": estica o contraste pela luminosidade (o 2% mais escuro vira preto e o 2% mais claro
 * vira branco). Deixa o papel branco e o texto escuro, sem perder as cores dos carimbos.
 */
export function ajustarNiveis(rgba: Uint8ClampedArray): void {
  const hist = new Uint32Array(256);
  const n = rgba.length / 4;
  for (let i = 0; i < rgba.length; i += 4) {
    hist[(rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8]++;
  }
  const corte = n * 0.02;
  let baixo = 0;
  for (let soma = 0; baixo < 255 && soma + hist[baixo] <= corte; baixo++) soma += hist[baixo];
  let alto = 255;
  for (let soma = 0; alto > 0 && soma + hist[alto] <= corte; alto--) soma += hist[alto];
  if (alto - baixo < 32) return; // imagem quase lisa: não mexe
  const tabela = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) tabela[v] = ((v - baixo) * 255) / (alto - baixo);
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = tabela[rgba[i]];
    rgba[i + 1] = tabela[rgba[i + 1]];
    rgba[i + 2] = tabela[rgba[i + 2]];
  }
}

/**
 * Reduz a foto para 1700 px no lado maior e JPEG 65%: legível para a IA e ~300 KB por página.
 * O Safari já entrega a foto na posição certa (gira pela orientação da câmera) e abre HEIC.
 */
export async function prepararFoto(arquivo: Blob): Promise<Blob> {
  const img = await carregarImagem(arquivo);
  const esc = Math.min(1, LADO_MAXIMO / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * esc);
  canvas.height = Math.round(img.naturalHeight * esc);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('O navegador não conseguiu preparar a foto.');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return paraJpeg(canvas);
}

/** Gera o JPEG da página e esvazia o canvas. */
export async function paraJpeg(canvas: HTMLCanvasElement, qualidade = 0.65): Promise<Blob> {
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', qualidade));
  canvas.width = 0; // libera a memória já (o Safari do iPhone tem limite para imagens abertas)
  canvas.height = 0;
  if (!blob) throw new Error('O navegador não conseguiu preparar a foto.');
  return blob;
}

export async function paginasDoPdf(arquivo: Blob): Promise<number> {
  const { PDFDocument } = await pdfLib();
  const doc = await PDFDocument.load(await arquivo.arrayBuffer(), { ignoreEncryption: true });
  return doc.getPageCount();
}

export async function montarPdf(itens: Item[], aoProgredir?: (feito: number, total: number) => void): Promise<Blob> {
  const { PDFDocument } = await pdfLib();
  const doc = await PDFDocument.create();
  for (let i = 0; i < itens.length; i++) {
    const it = itens[i];
    const bytes = await it.arquivo.arrayBuffer();
    if (it.tipo === 'foto') {
      const img = await doc.embedJpg(bytes);
      // Página do tamanho de uma A4, na orientação da foto, com a imagem inteira
      const deitada = img.width > img.height;
      const pw = deitada ? A4.altura : A4.largura;
      const ph = deitada ? A4.largura : A4.altura;
      const esc = Math.min(pw / img.width, ph / img.height);
      const w = img.width * esc;
      const h = img.height * esc;
      doc.addPage([pw, ph]).drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
    } else {
      const outro = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const paginas = await doc.copyPages(outro, outro.getPageIndices());
      paginas.forEach((p) => doc.addPage(p));
    }
    aoProgredir?.(i + 1, itens.length);
  }
  const conteudo = await doc.save();
  if (!conteudo.length) throw new Error('Não foi possível montar o arquivo no celular. Tente de novo.');
  return new Blob([conteudo as BlobPart], { type: 'application/pdf' });
}
