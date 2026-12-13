import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { areaConvexa, type Cantos, type Filtro, type Ponto } from './folha';
import { abrirFoto, antesDeGirar, detectar, edicaoDe, fotoInteira, refazerPagina, type Edicao, type Traco } from './pagina';
import type { Item } from './pdf';
import { Imagem } from './Scanner';

const FILTROS: { valor: Filtro; rotulo: string }[] = [
  { valor: 'auto', rotulo: 'Automático' },
  { valor: 'original', rotulo: 'Original' },
  { valor: 'cinza', rotulo: 'Cinza' },
  { valor: 'pb', rotulo: 'Preto e branco' },
];

interface Props {
  paginas: Item[];
  inicial: string;
  /** Abre direto no corte (quando as bordas não foram encontradas). */
  cortar?: boolean;
  aoTrocar: (id: string, p: Pick<Item, 'arquivo' | 'edicao'>) => void;
  aoExcluir: (id: string) => void;
  aoMover: (id: string, d: -1 | 1) => void;
  aoAdicionar: () => void;
  aoRefazer: (id: string) => void;
  aoConcluir: () => void;
}

/** Ver e editar as páginas: cortar, girar, filtros, apagar manchas, mudar a ordem, refazer e excluir. */
export default function Revisao({ paginas, inicial, cortar, aoTrocar, aoExcluir, aoMover, aoAdicionar, aoRefazer, aoConcluir }: Props) {
  const [id, setId] = useState(inicial);
  const [modo, setModo] = useState<'ver' | 'cortar' | 'filtro' | 'limpar'>(cortar ? 'cortar' : 'ver');
  const [fazendo, setFazendo] = useState(false);
  const [ampliada, setAmpliada] = useState(false);
  const faixa = useRef<HTMLDivElement>(null);

  const n = Math.max(0, paginas.findIndex((p) => p.id === id));
  const item = paginas[n];
  const e = edicaoDe(item);

  useEffect(() => {
    faixa.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [id, n, modo]);

  const editar = async (m: Partial<Edicao>) => {
    setFazendo(true);
    try {
      aoTrocar(item.id, await refazerPagina({ ...e, ...m }));
      return true;
    } catch (x: any) {
      alert(x.message || 'Não foi possível editar a página. Tente de novo.');
      return false;
    } finally {
      setFazendo(false);
    }
  };
  const ir = (novo: string) => { setId(novo); setAmpliada(false); };
  const excluir = () => {
    if (!confirm(`Excluir a página ${n + 1}?`)) return;
    const vizinha = paginas[n + 1] || paginas[n - 1];
    aoExcluir(item.id);
    if (vizinha) ir(vizinha.id); else aoConcluir();
  };

  if (modo === 'cortar') {
    return (
      <Corte key={item.id} edicao={e} fazendo={fazendo} aoCancelar={() => setModo('ver')}
        aoAplicar={async (cantos) => { if (await editar({ cantos, tracos: [] })) setModo('ver'); }} />
    );
  }

  return (
    <div className="scanner" role="dialog" aria-modal="true" aria-label="Ver e editar páginas">
      <div className="scanner-topo">
        {modo === 'ver' ? <button disabled={fazendo} onClick={aoAdicionar}>+ Página</button> : <button disabled={fazendo} onClick={() => setModo('ver')}>Voltar</button>}
        <span className="meio">{modo === 'limpar' ? 'Apagar manchas' : modo === 'filtro' ? 'Filtro' : `Página ${n + 1} de ${paginas.length}`}</span>
        <button disabled={fazendo} onClick={aoConcluir}>Concluir</button>
      </div>

      {modo === 'limpar' ? (
        <Limpeza item={item} fazendo={fazendo} aoApagar={(t) => editar({ tracos: [...e.tracos, t] })} />
      ) : (
        <div className={`scanner-area folhear${ampliada ? ' ampliada' : ''}`} onClick={() => setAmpliada(!ampliada)}>
          <Imagem arquivo={item.arquivo} alt={`Página ${n + 1}`} />
        </div>
      )}
      {fazendo && <div className="scanner-ocupado"><div className="girando" /></div>}

      {modo === 'ver' && (
        <>
          <p className="scanner-dica">{ampliada ? 'Arraste para ver. Toque para voltar.' : 'Toque na página para ampliar.'}</p>
          <div className="faixa" ref={faixa}>
            {paginas.map((p, i) => (
              <button key={p.id} aria-current={i === n} aria-label={`Página ${i + 1}`} disabled={fazendo} onClick={() => ir(p.id)}>
                <Imagem arquivo={p.arquivo} /><b>{i + 1}</b>
              </button>
            ))}
          </div>
          <div className="ferramentas">
            <button disabled={fazendo} onClick={() => setModo('cortar')}><i>⛶</i>Cortar</button>
            <button disabled={fazendo} onClick={() => editar({ giro: (e.giro + 1) % 4 })}><i>↻</i>Girar</button>
            <button disabled={fazendo} onClick={() => setModo('filtro')}><i>◐</i>Filtro</button>
            <button disabled={fazendo} onClick={() => { setAmpliada(false); setModo('limpar'); }}><i>✧</i>Limpar</button>
            <button disabled={fazendo || n === 0} onClick={() => aoMover(item.id, -1)}><i>←</i>Antes</button>
            <button disabled={fazendo || n === paginas.length - 1} onClick={() => aoMover(item.id, 1)}><i>→</i>Depois</button>
            <button disabled={fazendo} onClick={() => aoRefazer(item.id)}><i>⟲</i>Refazer</button>
            <button disabled={fazendo} onClick={excluir}><i>✕</i>Excluir</button>
          </div>
        </>
      )}
      {modo === 'filtro' && (
        <div className="filtros">
          {FILTROS.map((f) => (
            <button key={f.valor} aria-pressed={e.filtro === f.valor} disabled={fazendo} onClick={() => { if (e.filtro !== f.valor) editar({ filtro: f.valor }); }}>{f.rotulo}</button>
          ))}
        </div>
      )}
      {modo === 'limpar' && (
        <>
          <p className="scanner-dica">Passe o dedo sobre manchas, dedos ou furos. Cuidado para não cobrir o texto.</p>
          <div className="scanner-pe">
            <button className="scanner-sec" disabled={fazendo || !e.tracos.length} onClick={() => editar({ tracos: e.tracos.slice(0, -1) })}>Desfazer</button>
            <button className="scanner-ok" disabled={fazendo} onClick={() => setModo('ver')}>Pronto</button>
          </div>
        </>
      )}
    </div>
  );
}

const paraSvg = (svg: SVGSVGElement | null, e: PointerEvent): Ponto | null => {
  const m = svg?.getScreenCTM();
  if (!m) return null;
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
  return { x: p.x, y: p.y };
};

/** Pincel que cobre manchas com a cor do papel. */
function Limpeza({ item, fazendo, aoApagar }: { item: Item; fazendo: boolean; aoApagar: (t: Traco) => void }) {
  const [tam, setTam] = useState<{ w: number; h: number } | null>(null);
  const [pts, setPts] = useState<Ponto[]>([]);
  const svg = useRef<SVGSVGElement>(null);
  const { giro } = edicaoDe(item);

  useEffect(() => {
    let vale = true;
    createImageBitmap(item.arquivo).then((b) => { if (vale) setTam({ w: b.width, h: b.height }); b.close(); }).catch(() => {});
    return () => { vale = false; };
  }, [item.arquivo]);

  const RAIO = 0.014;
  const fim = () => {
    if (!pts.length || !tam) return;
    aoApagar({ raio: RAIO, pontos: pts.map((p) => antesDeGirar({ x: p.x / tam.w, y: p.y / tam.h }, giro)) });
    setPts([]);
  };
  return (
    <div className="scanner-area pintar">
      <Imagem arquivo={item.arquivo} />
      {!!tam && (
        <svg ref={svg} viewBox={`0 0 ${tam.w} ${tam.h}`}
          onPointerDown={(e) => { const p = paraSvg(svg.current, e); if (fazendo || !p) return; svg.current!.setPointerCapture(e.pointerId); setPts([p]); }}
          onPointerMove={(e) => { const p = pts.length && paraSvg(svg.current, e); if (p) setPts((x) => [...x, p]); }}
          onPointerUp={fim} onPointerCancel={() => setPts([])}>
          {!!pts.length && (
            <polyline className="pincel" strokeWidth={RAIO * 2 * Math.max(tam.w, tam.h)} points={[...pts, pts[pts.length - 1]].map((p) => `${p.x},${p.y}`).join(' ')} />
          )}
        </svg>
      )}
    </div>
  );
}

/** Foto original com os cantos e os lados para arrastar. A lupa mostra o que está embaixo do dedo. */
function Corte({ edicao, fazendo, aoCancelar, aoAplicar }: {
  edicao: Edicao; fazendo: boolean; aoCancelar: () => void; aoAplicar: (c: Cantos | null) => void;
}) {
  const [foto, setFoto] = useState<HTMLCanvasElement | null>(null);
  const [cantos, setCantos] = useState<Cantos | null>(null);
  const [inteira, setInteira] = useState(!edicao.cantos);
  const [aviso, setAviso] = useState('Arraste os cantos ou os lados até a borda da folha.');
  const [pega, setPega] = useState<{ i: number; lado: boolean; de: Ponto; antes: Cantos } | null>(null);
  const tela = useRef<HTMLCanvasElement>(null);
  const lupa = useRef<HTMLCanvasElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const w = foto?.width || 1, h = foto?.height || 1;

  useEffect(() => {
    let vale = true;
    abrirFoto(edicao.original).then((c) => {
      if (!vale) return;
      setFoto(c);
      setCantos(edicao.cantos || fotoInteira(c.width, c.height));
    }).catch((e) => { alert(e.message); aoCancelar(); });
    return () => { vale = false; };
  }, [edicao.original]); // a foto original não muda durante o corte

  useEffect(() => {
    const t = tela.current;
    if (!foto || !t) return;
    t.width = foto.width;
    t.height = foto.height;
    t.getContext('2d')!.drawImage(foto, 0, 0);
  }, [foto]);

  useEffect(() => {
    const l = lupa.current;
    if (!pega || pega.lado || !l || !foto || !cantos) return;
    const p = cantos[pega.i], raio = Math.max(w, h) * 0.05, ctx = l.getContext('2d')!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 240, 240);
    ctx.drawImage(foto, p.x - raio, p.y - raio, raio * 2, raio * 2, 0, 0, 240, 240);
    ctx.strokeStyle = '#f0b44c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(120, 90);
    ctx.lineTo(120, 150);
    ctx.moveTo(90, 120);
    ctx.lineTo(150, 120);
    ctx.stroke();
  }, [pega, cantos, foto, w, h]);

  const pegar = (e: PointerEvent, i: number, lado: boolean) => {
    const de = paraSvg(svg.current, e);
    if (fazendo || !de || !cantos) return;
    svg.current!.setPointerCapture(e.pointerId);
    setPega({ i, lado, de, antes: cantos });
  };
  const mover = (e: PointerEvent) => {
    const p = pega && paraSvg(svg.current, e);
    if (!pega || !p) return;
    const novo = [...pega.antes] as Cantos;
    for (const k of pega.lado ? [pega.i, (pega.i + 1) % 4] : [pega.i]) {
      novo[k] = {
        x: Math.min(w, Math.max(0, pega.antes[k].x + p.x - pega.de.x)),
        y: Math.min(h, Math.max(0, pega.antes[k].y + p.y - pega.de.y)),
      };
    }
    if (areaConvexa(novo) > w * h * 0.01) { setCantos(novo); setInteira(false); } // não deixa cruzar os cantos
  };
  const automatico = () => {
    const c = foto && detectar(foto, w, h);
    if (c) { setCantos(c); setInteira(false); }
    setAviso(c ? 'Bordas encontradas. Confira os cantos.' : 'Não achei as bordas. Arraste os cantos até a folha.');
  };

  const raio = Math.max(w, h) / 60;
  const canto = pega && !pega.lado && cantos ? cantos[pega.i] : null;
  return (
    <div className="scanner" role="dialog" aria-modal="true" aria-label="Cortar página">
      <div className="scanner-topo">
        <button disabled={fazendo} onClick={automatico}>Achar bordas</button>
        <span className="meio">Cortar</span>
        <button disabled={fazendo} onClick={() => { setCantos(fotoInteira(w, h)); setInteira(true); }}>Foto inteira</button>
      </div>
      <div className="scanner-area pintar">
        <canvas ref={tela} />
        {!!cantos && (
          <svg ref={svg} viewBox={`0 0 ${w} ${h}`} onPointerMove={mover} onPointerUp={() => setPega(null)} onPointerCancel={() => setPega(null)}>
            <polygon className="folha" points={cantos.map((p) => `${p.x},${p.y}`).join(' ')} />
            {cantos.map((p, i) => {
              const q = cantos[(i + 1) % 4], x = (p.x + q.x) / 2, y = (p.y + q.y) / 2;
              return (
                <g key={`l${i}`} className="canto lateral" onPointerDown={(e) => pegar(e, i, true)}>
                  <circle cx={x} cy={y} r={raio * 2.6} fill="transparent" />
                  <circle className="bolinha" cx={x} cy={y} r={raio * 0.65} />
                </g>
              );
            })}
            {cantos.map((p, i) => (
              <g key={`c${i}`} className="canto" onPointerDown={(e) => pegar(e, i, false)}>
                <circle cx={p.x} cy={p.y} r={raio * 3} fill="transparent" />
                <circle className="bolinha" cx={p.x} cy={p.y} r={raio} />
              </g>
            ))}
          </svg>
        )}
        {!!canto && <canvas ref={lupa} width={240} height={240} className={`lupa${canto.x < w / 2 && canto.y < h / 2 ? ' direita' : ''}`} />}
      </div>
      <p className="scanner-dica">{aviso}</p>
      <div className="scanner-pe">
        <button className="scanner-sec" disabled={fazendo} onClick={aoCancelar}>Cancelar</button>
        <button className="scanner-ok" disabled={fazendo || !cantos} onClick={() => aoAplicar(inteira ? null : cantos)}>{fazendo ? 'Cortando…' : 'Aplicar'}</button>
      </div>
    </div>
  );
}
