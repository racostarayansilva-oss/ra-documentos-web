import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { carregarImagem, paraJpeg } from './pdf';
import { LADO_DETECCAO, acharFolha, areaConvexa, clarearPapel, endireitar, type Cantos } from './folha';

const LADO_FOTO = 2600; // limite da foto em alta, para não faltar memória no iPhone

/** Procura a folha numa cópia pequena da imagem e devolve os cantos na escala da imagem original. */
function detectar(fonte: CanvasImageSource, w: number, h: number, rascunho: HTMLCanvasElement): Cantos | null {
  const esc = LADO_DETECCAO / Math.max(w, h);
  rascunho.width = Math.round(w * esc);
  rascunho.height = Math.round(h * esc);
  const ctx = rascunho.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(fonte, 0, 0, rascunho.width, rascunho.height);
  const c = acharFolha(ctx.getImageData(0, 0, rascunho.width, rascunho.height));
  return c && (c.map((p) => ({ x: p.x / esc, y: p.y / esc })) as Cantos);
}

function copiar(fonte: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const esc = Math.min(1, LADO_FOTO / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * esc);
  c.height = Math.round(h * esc);
  c.getContext('2d')!.drawImage(fonte, 0, 0, c.width, c.height);
  return c;
}

const pontos = (c: Cantos) => c.map((p) => `${p.x},${p.y}`).join(' ');

interface Foto { canvas: HTMLCanvasElement; cantos: Cantos; achou: boolean }

/** Tela cheia: câmera com as bordas da folha marcadas, ajuste dos cantos e várias páginas seguidas. */
export default function Scanner({ aoAdicionar, aoFechar }: { aoAdicionar: (pagina: Blob) => void; aoFechar: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const [rascunho] = useState(() => document.createElement('canvas'));
  const [tam, setTam] = useState({ w: 0, h: 0 });
  const [aoVivo, setAoVivo] = useState<Cantos | null>(null);
  const [foto, setFoto] = useState<Foto | null>(null);
  const [erro, setErro] = useState('');
  const [paginas, setPaginas] = useState(0);
  const [tentativa, setTentativa] = useState(0);

  // Liga a câmera e desliga ao sair
  useEffect(() => {
    let parado = false;
    let fluxo: MediaStream | null = null;
    const desligar = () => fluxo?.getTracks().forEach((t) => t.stop());
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('sem câmera');
        fluxo = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
        });
        if (parado) return desligar();
        video.current!.srcObject = fluxo;
        await video.current!.play();
      } catch (e: any) {
        desligar();
        if (parado) return;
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

  // Procura a folha na imagem ao vivo
  const ajustando = !!foto;
  useEffect(() => {
    if (ajustando || erro) return;
    let falhas = 0;
    const t = setInterval(() => {
      const v = video.current;
      if (!v || v.readyState < 2 || !v.videoWidth) return;
      const w = v.videoWidth, h = v.videoHeight;
      setTam((x) => (x.w === w && x.h === h ? x : { w, h }));
      const c = detectar(v, w, h, rascunho);
      falhas = c ? 0 : falhas + 1;
      if (c || falhas > 3) setAoVivo(c); // uma falha isolada não faz o contorno piscar
    }, 160);
    return () => clearInterval(t);
  }, [ajustando, erro, rascunho]);

  // A página de trás não rola enquanto o scanner está aberto
  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = antes; };
  }, []);

  const usar = (canvas: HTMLCanvasElement) => {
    const { width: w, height: h } = canvas;
    const c = detectar(canvas, w, h, rascunho);
    const x = w * 0.06, y = h * 0.06;
    setFoto({ canvas, achou: !!c, cantos: c || [{ x, y }, { x: w - x, y }, { x: w - x, y: h - y }, { x, y: h - y }] });
  };

  const capturar = () => {
    const v = video.current;
    if (v?.videoWidth) usar(copiar(v, v.videoWidth, v.videoHeight));
  };

  const escolhida = async (arquivo?: File) => {
    if (!arquivo) return;
    try {
      const img = await carregarImagem(arquivo);
      usar(copiar(img, img.naturalWidth, img.naturalHeight));
    } catch (e: any) {
      alert(e.message);
    }
  };

  const voltarCamera = () => {
    setFoto(null);
    setAoVivo(null);
    video.current?.play().catch(() => {});
  };

  return (
    <div className="scanner" role="dialog" aria-modal="true" aria-label="Escanear documento">
      <div className="scanner-topo">
        <button onClick={aoFechar}>{paginas ? 'Concluir' : 'Cancelar'}</button>
        <span>{paginas ? `${paginas} página(s) adicionada(s)` : 'Escanear documento'}</span>
      </div>
      <div className="scanner-area">
        <video ref={video} playsInline muted autoPlay />
        {!!aoVivo && !erro && <svg viewBox={`0 0 ${tam.w} ${tam.h}`}><polygon className="folha" points={pontos(aoVivo)} /></svg>}
        {!!erro && <p className="scanner-erro">{erro}</p>}
      </div>
      <p className="scanner-dica">
        {erro ? '' : aoVivo ? 'Folha encontrada. Toque no botão para escanear.' : 'Mostre a folha inteira, sobre um fundo mais escuro.'}
      </p>
      <div className="scanner-pe">
        {erro ? (
          <>
            <input ref={entrada} type="file" accept="image/*" capture="environment" hidden
              onChange={(e) => { const a = e.target.files?.[0]; e.target.value = ''; escolhida(a); }} />
            <button className="scanner-sec" onClick={() => { setErro(''); setTentativa((t) => t + 1); }}>Tentar de novo</button>
            <button className="scanner-ok" onClick={() => entrada.current?.click()}>Tirar foto</button>
          </>
        ) : (
          <button className="disparo" aria-label="Escanear página" disabled={!tam.w} onClick={capturar} />
        )}
      </div>
      {!!foto && (
        <Ajuste foto={foto} aoRefazer={voltarCamera}
          aoConfirmar={(b) => { aoAdicionar(b); setPaginas((n) => n + 1); voltarCamera(); }} />
      )}
    </div>
  );
}

/** Foto parada com os quatro cantos para arrastar. A lupa mostra o que está embaixo do dedo. */
function Ajuste({ foto, aoRefazer, aoConfirmar }: { foto: Foto; aoRefazer: () => void; aoConfirmar: (b: Blob) => void }) {
  const { canvas } = foto;
  const { width: w, height: h } = canvas;
  const [cantos, setCantos] = useState(foto.cantos);
  const [puxando, setPuxando] = useState(-1);
  const [fazendo, setFazendo] = useState(false);
  const tela = useRef<HTMLCanvasElement>(null);
  const lupa = useRef<HTMLCanvasElement>(null);
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const t = tela.current!;
    t.width = w;
    t.height = h;
    t.getContext('2d')!.drawImage(canvas, 0, 0);
  }, [canvas, w, h]);

  useEffect(() => {
    const l = lupa.current;
    if (puxando < 0 || !l) return;
    const p = cantos[puxando], raio = Math.max(w, h) * 0.05, ctx = l.getContext('2d')!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 240, 240);
    ctx.drawImage(canvas, p.x - raio, p.y - raio, raio * 2, raio * 2, 0, 0, 240, 240);
    ctx.strokeStyle = '#f0b44c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(120, 90);
    ctx.lineTo(120, 150);
    ctx.moveTo(90, 120);
    ctx.lineTo(150, 120);
    ctx.stroke();
  }, [puxando, cantos, canvas, w, h]);

  const mover = (e: PointerEvent) => {
    const m = svg.current?.getScreenCTM();
    if (puxando < 0 || !m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    setCantos((c) => {
      const n = [...c] as Cantos;
      n[puxando] = { x: Math.min(w, Math.max(0, p.x)), y: Math.min(h, Math.max(0, p.y)) };
      return areaConvexa(n) > w * h * 0.01 ? n : c; // não deixa cruzar os cantos
    });
  };

  const confirmar = async () => {
    setFazendo(true);
    await new Promise((r) => setTimeout(r, 30)); // deixa o "Cortando…" aparecer
    try {
      const pagina = endireitar(canvas.getContext('2d')!.getImageData(0, 0, w, h), cantos);
      clarearPapel(pagina);
      const c = document.createElement('canvas');
      c.width = pagina.width;
      c.height = pagina.height;
      const ctx = c.getContext('2d')!;
      const dados = ctx.createImageData(pagina.width, pagina.height);
      dados.data.set(pagina.data);
      ctx.putImageData(dados, 0, 0);
      aoConfirmar(await paraJpeg(c));
    } catch (e: any) {
      alert(e.message || 'Não foi possível preparar a página. Tente de novo.');
      setFazendo(false);
    }
  };

  const raio = Math.max(w, h) / 60;
  const puxado = cantos[puxando];
  return (
    <div className="scanner-ajuste">
      <div className="scanner-topo">
        <span>{foto.achou ? 'Confira os cantos da folha' : 'Não achei as bordas: arraste os cantos até a folha'}</span>
      </div>
      <div className="scanner-area">
        <canvas ref={tela} />
        <svg ref={svg} viewBox={`0 0 ${w} ${h}`} onPointerMove={mover} onPointerUp={() => setPuxando(-1)} onPointerCancel={() => setPuxando(-1)}>
          <polygon className="folha" points={pontos(cantos)} />
          {cantos.map((p, i) => (
            <g key={i} className="canto" onPointerDown={(e) => { if (fazendo) return; svg.current?.setPointerCapture(e.pointerId); setPuxando(i); }}>
              <circle cx={p.x} cy={p.y} r={raio * 3.2} fill="transparent" />
              <circle className="bolinha" cx={p.x} cy={p.y} r={raio} />
            </g>
          ))}
        </svg>
        {!!puxado && <canvas ref={lupa} width={240} height={240} className={`lupa${puxado.x < w / 2 && puxado.y < h / 2 ? ' direita' : ''}`} />}
      </div>
      <p className="scanner-dica">Arraste as bolinhas se a marcação não estiver na borda do papel.</p>
      <div className="scanner-pe">
        <button className="scanner-sec" disabled={fazendo} onClick={aoRefazer}>Refazer</button>
        <button className="scanner-ok" disabled={fazendo} onClick={confirmar}>{fazendo ? 'Cortando…' : 'Usar página'}</button>
      </div>
    </div>
  );
}
