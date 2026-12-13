import { useEffect, useRef, useState } from 'react';
import Revisao from './Revisao';
import { CapturaAutomatica, nitidez, type Aviso } from './captura';
import { acharFolha, type Cantos } from './folha';
import { abrirFoto, copiar, criarPagina, detectar, escalar, miniatura, novoCanvas } from './pagina';
import type { Item } from './pdf';

const CHAVE_MODO = 'ra-documentos-scanner-manual';
const AVISOS: Record<Aviso, string> = {
  procurando: 'Procurando o documento…',
  escuro: 'Está escuro. Ligue a lanterna ou procure mais luz.',
  longe: 'Aproxime o celular da folha.',
  cortada: 'Mostre a folha inteira, com uma sobra em volta.',
  firme: 'Segure firme…',
  proxima: 'Página escaneada. Coloque a próxima folha.',
  repetida: 'Esta página já foi escaneada. Para repetir, toque no botão.',
};

interface Props {
  /** Páginas do envio que podem ser vistas e editadas (fotos e páginas escaneadas). */
  paginas: Item[];
  /** Página para abrir direto na revisão; sem ela, abre a câmera. */
  inicial?: string;
  aoAdicionar: (p: Pick<Item, 'arquivo' | 'edicao'>) => string;
  aoTrocar: (id: string, p: Pick<Item, 'arquivo' | 'edicao'>) => void;
  aoExcluir: (id: string) => void;
  aoMover: (id: string, d: -1 | 1) => void;
  aoFechar: () => void;
}

type Tela = { nome: 'camera'; refazer?: string } | { nome: 'revisao'; id: string; cortar?: boolean };

/** Scanner em tela cheia. As páginas vão direto para o envio (e o rascunho): fechar o app no meio não perde nada. */
export default function Scanner({ paginas, inicial, aoAdicionar, aoTrocar, aoExcluir, aoMover, aoFechar }: Props) {
  const [tela, setTela] = useState<Tela>(inicial ? { nome: 'revisao', id: inicial } : { nome: 'camera' });

  // A página de trás não rola enquanto o scanner está aberto
  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = antes; };
  }, []);

  if (tela.nome === 'revisao' && paginas.length) {
    return (
      <Revisao key={tela.cortar ? tela.id : 'revisao'} paginas={paginas} inicial={tela.id} cortar={tela.cortar} aoTrocar={aoTrocar} aoExcluir={aoExcluir} aoMover={aoMover}
        aoAdicionar={() => setTela({ nome: 'camera' })} aoRefazer={(id) => setTela({ nome: 'camera', refazer: id })} aoConcluir={aoFechar} />
    );
  }
  const refazer = tela.nome === 'camera' ? tela.refazer : undefined;
  const ultima = paginas[paginas.length - 1];
  return (
    <Camera total={paginas.length} ultima={ultima} refazendo={!!refazer}
      aoPagina={(p, achou) => {
        const id = refazer || aoAdicionar(p);
        if (refazer) aoTrocar(refazer, p);
        // Sem bordas (ou refazendo): mostra a página já para conferir
        if (refazer || !achou) setTela({ nome: 'revisao', id, cortar: !achou });
      }}
      aoRevisar={() => { if (ultima) setTela({ nome: 'revisao', id: refazer || ultima.id }); }}
      aoFechar={() => (refazer ? setTela({ nome: 'revisao', id: refazer }) : aoFechar())} />
  );
}

function Camera({ total, ultima, refazendo, aoPagina, aoRevisar, aoFechar }: {
  total: number; ultima?: Item; refazendo: boolean;
  aoPagina: (p: Pick<Item, 'arquivo' | 'edicao'>, achou: boolean) => void; aoRevisar: () => void; aoFechar: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const trilha = useRef<MediaStreamTrack | null>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const foto = useRef<HTMLInputElement>(null);
  const ocupado = useRef(false);
  const [rascunho] = useState(() => novoCanvas(1, 1));
  const [automatica] = useState(() => new CapturaAutomatica());
  const [manual, setManual] = useState(() => { try { return localStorage.getItem(CHAVE_MODO) === '1'; } catch { return false; } });
  const [tam, setTam] = useState({ w: 0, h: 0 });
  const [folha, setFolha] = useState<Cantos | null>(null);
  const [aviso, setAviso] = useState<Aviso>('procurando');
  const [progresso, setProgresso] = useState(0);
  const [preparando, setPreparando] = useState('');
  const [luz, setLuz] = useState<boolean | null>(null); // null = o aparelho não deixa controlar a lanterna
  const [erro, setErro] = useState('');
  const [tentativa, setTentativa] = useState(0);

  // Liga a câmera e desliga ao sair
  useEffect(() => {
    let parado = false;
    let fluxo: MediaStream | null = null;
    const desligar = () => { fluxo?.getTracks().forEach((t) => t.stop()); trilha.current = null; };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('sem câmera');
        const f = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
        });
        fluxo = f;
        if (parado) return f.getTracks().forEach((t) => t.stop());
        trilha.current = f.getVideoTracks()[0];
        const pode = trilha.current.getCapabilities?.() as { torch?: boolean } | undefined;
        setLuz(pode?.torch ? false : null);
        video.current!.srcObject = f;
        await video.current!.play();
      } catch (e: any) {
        if (parado) return;
        desligar();
        setErro(e?.name === 'NotAllowedError'
          ? 'O app não tem permissão para usar a câmera. Permita a câmera para este site nos Ajustes do celular e tente de novo, ou tire a foto pelo botão abaixo.'
          : 'Não foi possível abrir a câmera ao vivo. Tire a foto pelo botão abaixo: o app corta e endireita do mesmo jeito.');
      }
    })();
    // O iPhone desliga a câmera quando o app vai para segundo plano: religa na volta
    const voltou = () => {
      if (document.visibilityState !== 'visible' || !fluxo) return;
      if (fluxo.getVideoTracks().some((t) => t.readyState === 'ended')) setTentativa((t) => t + 1);
      else video.current?.play().catch(() => {});
    };
    document.addEventListener('visibilitychange', voltou);
    return () => { parado = true; document.removeEventListener('visibilitychange', voltou); desligar(); };
  }, [tentativa]);

  const guardar = async (canvas: HTMLCanvasElement, cantos: Cantos | null) => {
    aoPagina(await criarPagina(canvas, cantos), !!cantos);
    canvas.width = 0;
    canvas.height = 0;
  };

  const capturar = async () => {
    const v = video.current;
    if (!v?.videoWidth || ocupado.current) return;
    ocupado.current = true;
    setPreparando('Escaneando…');
    try {
      // Três quadros seguidos: fica com o mais nítido, para a tremida da mão não borrar o texto
      const w = v.videoWidth, h = v.videoHeight;
      const amostra = novoCanvas(320, 320), ctx = amostra.getContext('2d', { willReadFrequently: true })!;
      let melhor: HTMLCanvasElement | null = null, nota = -1;
      for (let i = 0; i < 3; i++) {
        if (i) await new Promise((r) => setTimeout(r, 70));
        if (v.videoWidth !== w) break;
        const c = copiar(v, w, h);
        ctx.drawImage(c, (c.width - 320) / 2, (c.height - 320) / 2, 320, 320, 0, 0, 320, 320);
        const n = nitidez(ctx.getImageData(0, 0, 320, 320));
        const sobra: HTMLCanvasElement | null = n > nota ? melhor : c;
        if (n > nota) { nota = n; melhor = c; }
        if (sobra) { sobra.width = 0; sobra.height = 0; }
      }
      const { pixels, escala } = miniatura(melhor!, melhor!.width, melhor!.height, rascunho);
      const c = acharFolha(pixels);
      automatica.capturou(pixels, c);
      navigator.vibrate?.(40);
      await guardar(melhor!, c && escalar(c, 1 / escala));
    } catch (e: any) {
      alert(e.message || 'Não foi possível preparar a página. Tente de novo.');
    } finally {
      ocupado.current = false;
      setPreparando('');
      setProgresso(0);
    }
  };
  const disparar = useRef(capturar);
  disparar.current = capturar;

  // Procura a folha na imagem ao vivo e dispara sozinho quando ela está parada
  useEffect(() => {
    if (erro) return;
    let falhas = 0;
    const t = setInterval(() => {
      const v = video.current;
      if (ocupado.current || !v || v.readyState < 2 || !v.videoWidth) return;
      const w = v.videoWidth, h = v.videoHeight;
      setTam((x) => (x.w === w && x.h === h ? x : { w, h }));
      const { pixels, escala } = miniatura(v, w, h, rascunho);
      const c = acharFolha(pixels);
      falhas = c ? 0 : falhas + 1;
      if (c || falhas > 3) setFolha(c && escalar(c, 1 / escala)); // uma falha isolada não faz o contorno piscar
      const l = automatica.avaliar(pixels, c, performance.now());
      setAviso(l.aviso);
      setProgresso(manual ? 0 : l.progresso);
      if (l.disparar && !manual) disparar.current();
    }, 130);
    return () => clearInterval(t);
  }, [erro, manual, rascunho, automatica]);

  const importar = async (lista: FileList | null) => {
    const arquivos = Array.from(lista || []);
    if (!arquivos.length || ocupado.current) return;
    ocupado.current = true;
    try {
      for (let i = 0; i < arquivos.length; i++) {
        setPreparando(arquivos.length > 1 ? `Preparando ${i + 1} de ${arquivos.length}…` : 'Preparando…');
        const c = await abrirFoto(arquivos[i]);
        const cantos = detectar(c, c.width, c.height);
        // Várias de uma vez: segue até o fim; as que ficaram sem corte podem ser ajustadas na revisão
        aoPagina(await criarPagina(c, cantos), !!cantos || arquivos.length > 1);
        c.width = 0;
        c.height = 0;
        if (refazendo) break;
      }
    } catch (e: any) {
      alert(e.message);
    } finally {
      ocupado.current = false;
      setPreparando('');
    }
  };

  const trocarModo = () => {
    setManual(!manual);
    try { localStorage.setItem(CHAVE_MODO, manual ? '0' : '1'); } catch { /* navegação privada */ }
  };
  const trocarLuz = async () => {
    try {
      await trilha.current?.applyConstraints({ advanced: [{ torch: !luz } as MediaTrackConstraintSet] });
      setLuz(!luz);
    } catch { setLuz(null); }
  };

  const texto = preparando || (manual && aviso !== 'escuro' && aviso !== 'longe' && aviso !== 'cortada'
    ? (folha ? 'Documento encontrado. Toque no botão.' : 'Aponte para o documento.') : AVISOS[aviso]);
  return (
    <div className="scanner" role="dialog" aria-modal="true" aria-label="Escanear documento">
      <div className="scanner-topo">
        <button onClick={aoFechar}>{refazendo ? 'Voltar' : total ? 'Concluir' : 'Cancelar'}</button>
        <span />
        {luz !== null && <button aria-pressed={luz} onClick={trocarLuz}>Lanterna: {luz ? 'ligada' : 'desligada'}</button>}
        {!erro && <button className="modo" aria-pressed={!manual} onClick={trocarModo}>{manual ? 'Manual' : 'Automático'}</button>}
      </div>
      <div className="scanner-area">
        <video ref={video} playsInline muted autoPlay />
        {!!folha && !erro && (
          <svg viewBox={`0 0 ${tam.w} ${tam.h}`}>
            <polygon className="folha" style={{ fillOpacity: 0.15 + progresso * 0.35 }} points={folha.map((p) => `${p.x},${p.y}`).join(' ')} />
          </svg>
        )}
        {!!erro && <p className="scanner-erro">{erro}</p>}
        {!erro && <p className="scanner-aviso" aria-live="polite">{texto}</p>}
        {!!erro && !!preparando && <p className="scanner-aviso">{preparando}</p>}
      </div>
      <input ref={galeria} type="file" accept="image/*" multiple={!refazendo} hidden onChange={(e) => { importar(e.target.files); e.target.value = ''; }} />
      <input ref={foto} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { importar(e.target.files); e.target.value = ''; }} />
      <div className="scanner-pe">
        <div className="scanner-lado"><button className="scanner-galeria" disabled={!!preparando} onClick={() => galeria.current?.click()}>Galeria</button></div>
        {erro ? (
          <div className="scanner-erro-botoes">
            <button className="scanner-ok" disabled={!!preparando} onClick={() => foto.current?.click()}>Tirar foto</button>
            <button className="scanner-galeria" onClick={() => { setErro(''); setTentativa((t) => t + 1); }}>Tentar de novo</button>
          </div>
        ) : (
          <button className="disparo" aria-label="Escanear página" disabled={!tam.w || !!preparando} onClick={capturar}
            style={{ background: `conic-gradient(var(--ouro) ${progresso * 360}deg, #fff 0)` }} />
        )}
        <div className="scanner-lado">
          {!!ultima && !refazendo && (
            <button className="pilha" aria-label={`Ver e editar as ${total} páginas`} disabled={!!preparando} onClick={aoRevisar}>
              <Imagem arquivo={ultima.arquivo} /><b>{total}</b>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function Imagem({ arquivo, className, alt = '' }: { arquivo: Blob; className?: string; alt?: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const u = URL.createObjectURL(arquivo);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [arquivo]);
  return url ? <img className={className} src={url} alt={alt} draggable={false} /> : null;
}
