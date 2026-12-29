// Vales e perícias no app: pedir dinheiro ao escritório (para uma perícia ou outro gasto), acompanhar o pedido,
// prestar contas depois de receber e registrar as perícias (quem fez, quando, onde). A aprovação e o pagamento são no painel.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  alterarPericia, cancelarVale, criarPericia, dataBr, lerValor, enviarComprovante, listarPericias, listarVales, moeda, opcoesVales, pedirVale, prestarContas,
  type Opcao, type OpcoesVales, type Pericia, type Vale,
} from './api';
import { EscolherComprovante } from './Comprovante';
import { montarPdf, type Item } from './pdf';

const CLASSE_VALE: Record<Vale['situacao'], string> = { pedido: 'ouro', aprovado: 'ouro', pago: 'ok', recusado: 'vermelho', cancelado: 'mudo' };
const CLASSE_PERICIA: Record<Pericia['situacao'], string> = { agendada: 'ouro', realizada: 'ok', faltou: 'vermelho', cancelada: 'mudo' };
const situacaoVale = (v: Vale, ov: OpcoesVales) => (v.antigo && v.situacao === 'pedido' ? 'Antigo, a confirmar' : rotulo(ov.situacoesVale, v.situacao));
const rotulo = (l: Opcao[], v?: string) => l.find((x) => x.valor === v)?.rotulo || v || '';
const hoje = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const mandarComprovante = async (id: string, itens: Item[]) => enviarComprovante(id, await montarPdf(itens));

export default function Vales({ ativa }: { ativa: boolean }) {
  const [parte, setParte] = useState<'vales' | 'pericias'>('vales');
  const [ov, setOv] = useState<OpcoesVales | null>(null);
  const [vales, setVales] = useState<Vale[] | null>(null);
  const [pericias, setPericias] = useState<Pericia[]>([]);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  // Formulário aberto: pedir vale (com a perícia já escolhida, se veio de uma perícia) ou nova perícia
  const [pedindo, setPedindo] = useState<{ periciaId: string; antigo?: boolean } | null>(null);
  const [novaPericia, setNovaPericia] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const [o, v, p] = await Promise.all([opcoesVales(), listarVales(), listarPericias()]);
      setOv(o); setVales(v); setPericias(p); setErro('');
    } catch (e: any) { setErro(e.message); }
  }, []);
  useEffect(() => { if (ativa) carregar(); }, [ativa, carregar]);

  const feito = (msg: string) => { setAviso(msg); setPedindo(null); setNovaPericia(false); carregar(); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  if (!ov || !vales) return <div className="conteudo">{erro ? <p className="erro">{erro}</p> : <div className="girando" />}</div>;

  const meus = vales.filter((v) => v.solicitanteId === ov.eu);
  const outros = vales.filter((v) => v.solicitanteId !== ov.eu);
  const aberto = meus.filter((v) => !v.antigo && (v.situacao === 'pedido' || v.situacao === 'aprovado')).reduce((s, v) => s + v.valor, 0);
  const semContas = meus.filter((v) => v.situacao === 'pago' && v.gasto === undefined).length;

  return (
    <div className="conteudo">
      <div className="chips separar">
        <button type="button" className={`chip grande${parte === 'vales' ? ' ativo' : ''}`} onClick={() => setParte('vales')}>Meus vales</button>
        <button type="button" className={`chip grande${parte === 'pericias' ? ' ativo' : ''}`} onClick={() => setParte('pericias')}>Perícias</button>
      </div>
      {!!erro && <p className="erro">{erro}</p>}
      {!!aviso && <p className="sucesso" onClick={() => setAviso('')}>{aviso}</p>}

      {parte === 'vales' && (
        <>
          {pedindo ? (
            <PedirVale ov={ov} pericias={pericias} inicial={pedindo.periciaId} antigo={pedindo.antigo} aoCancelar={() => setPedindo(null)}
              aoPedir={feito} />
          ) : (
            <>
              <button className="botao" onClick={() => { setAviso(''); setPedindo({ periciaId: '' }); }}>Pedir vale</button>
              {!!ov.formasComComprovante && (
                <button className="botao-sec atualizar" onClick={() => { setAviso(''); setPedindo({ periciaId: '', antigo: true }); }}>Registrar vale antigo (já pago)</button>
              )}
            </>
          )}
          {(aberto > 0 || semContas > 0) && (
            <p className="mudo resumo-vales">
              {aberto > 0 && <>Aguardando o escritório: <b>{moeda(aberto)}</b>. </>}
              {semContas > 0 && <span className="vermelho-texto">{semContas} vale(s) pago(s) esperando a sua prestação de contas.</span>}
            </p>
          )}
          {!meus.length && !pedindo && <p className="mudo">Você ainda não pediu nenhum vale.</p>}
          {meus.map((v) => <CartaoVale key={v.id} v={v} ov={ov} aoMudar={carregar} />)}
          {outros.length > 0 && (
            <>
              <h2 className="titulo-lista">Vales da equipe</h2>
              {ov.podeAprovar && <p className="mudo">Aprove, recuse e pague no painel do escritório.</p>}
              {outros.map((v) => <CartaoVale key={v.id} v={v} ov={ov} aoMudar={carregar} mostrarNome />)}
            </>
          )}
        </>
      )}

      {parte === 'pericias' && (
        <>
          {novaPericia ? (
            <Secao titulo="Nova perícia">
              <CamposPericia ov={ov} aoCancelar={() => setNovaPericia(false)}
                aoSalvar={async (p) => { await criarPericia(p); feito('Perícia cadastrada.'); }} />
            </Secao>
          ) : (
            <button className="botao" onClick={() => { setAviso(''); setNovaPericia(true); }}>Cadastrar perícia</button>
          )}
          {!pericias.length && !novaPericia && <p className="mudo">Nenhuma perícia cadastrada.</p>}
          {pericias.map((p) => (
            <CartaoPericia key={p.id} p={p} ov={ov} aoMudar={carregar}
              aoPedirVale={() => { setAviso(''); setPedindo({ periciaId: p.id }); setParte('vales'); window.scrollTo({ top: 0 }); }} />
          ))}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- vales

function CartaoVale({ v, ov, aoMudar, mostrarNome }: { v: Vale; ov: OpcoesVales; aoMudar: () => void; mostrarNome?: boolean }) {
  const [contas, setContas] = useState(false);
  const [comprovante, setComprovante] = useState<Item[] | null>(null); // null = não está enviando comprovante
  const [gasto, setGasto] = useState('');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const aberto = v.situacao === 'pedido' || v.situacao === 'aprovado';
  const sobra = v.gasto !== undefined ? Math.round((v.valor - v.gasto) * 100) / 100 : 0;

  const agir = async (f: () => Promise<unknown>) => {
    setErro(''); setOcupado(true);
    try { await f(); setContas(false); setComprovante(null); aoMudar(); } catch (e: any) { setErro(e.message); } finally { setOcupado(false); }
  };

  return (
    <div className="cartao">
      <div className="cartao-topo">
        <b className="texto uma-linha">{moeda(v.valor)}{mostrarNome ? ` · ${v.solicitanteNome}` : ''}</b>
        <span className={`etiqueta ${CLASSE_VALE[v.situacao]}`}>{situacaoVale(v, ov)}</span>
      </div>
      <div className="texto">{v.pericia ? `Perícia de ${v.pericia.clienteNome} · ${dataBr(v.pericia.data)}` : rotulo(ov.motivos, v.motivo)}</div>
      {!!v.descricao && <div className="mudo">{v.descricao}</div>}
      <div className="mudo">{v.antigo ? 'Lançado' : 'Pedido'} em {quando(v.criadoEm)}{v.criadoPorNome !== v.solicitanteNome ? ` por ${v.criadoPorNome}` : ''}</div>
      {(v.situacao === 'pago' || v.antigo) && !!v.pagoEm && <div className="mudo">Pago em {v.antigo ? dataBr(v.pagoEm.slice(0, 10)) : quando(v.pagoEm)} · {rotulo(ov.formasPagamento, v.formaPagamento)}</div>}
      {v.situacao === 'recusado' && !!v.motivoRecusa && <p className="erro junto">Motivo: {v.motivoRecusa}</p>}
      {v.gasto !== undefined && (
        <div className="mudo">Gastou {moeda(v.gasto)}{sobra > 0 ? ` · sobrou ${moeda(sobra)}` : sobra < 0 ? ` · faltou ${moeda(-sobra)}` : ''}</div>
      )}
      {v.situacao === 'pago' && v.gasto === undefined && !contas && <div className="vermelho-texto">Falta informar quanto foi gasto.</div>}

      {contas && (
        <div className="junto-form">
          <label className="rotulo">Quanto você gastou de fato? (R$)</label>
          <input className="campo" inputMode="decimal" value={gasto} onChange={(e) => setGasto(e.target.value)} placeholder="0,00" />
          <label className="rotulo">Observação</label>
          <input className="campo" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: devolvi o troco em dinheiro" />
        </div>
      )}
      {!!comprovante && <EscolherComprovante itens={comprovante} aoMudar={setComprovante} ocupado={ocupado} />}
      {!!erro && <p className="erro junto">{erro}</p>}
      <div className="cartao-links">
        {v.situacao === 'pago' && !contas && !comprovante && (
          <button className="link" onClick={() => { setGasto(v.gasto !== undefined ? v.gasto.toFixed(2).replace('.', ',') : ''); setObs(v.prestacaoObs || ''); setContas(true); }}>
            {v.gasto === undefined ? 'Prestar contas' : 'Corrigir gasto'}
          </button>
        )}
        {contas && (
          <>
            <button className="link" disabled={ocupado} onClick={() => agir(() => prestarContas(v.id, gasto, obs))}>{ocupado ? 'Salvando…' : 'Salvar'}</button>
            <button className="link mudo-botao" onClick={() => setContas(false)}>Cancelar</button>
          </>
        )}
        {comprovante ? (
          <>
            <button className="link" disabled={ocupado || !comprovante.length} onClick={() => agir(() => mandarComprovante(v.id, comprovante))}>{ocupado ? 'Enviando…' : 'Enviar'}</button>
            <button className="link mudo-botao" disabled={ocupado} onClick={() => { setComprovante(null); setErro(''); }}>Cancelar</button>
          </>
        ) : !contas && (
          <>
            {!!v.comprovante && <a className="link" href={v.comprovante.link} target="_blank" rel="noopener noreferrer">Ver comprovante</a>}
            {v.podeEnviarComprovante && <button className="link" onClick={() => { setErro(''); setComprovante([]); }}>{v.comprovante ? 'Trocar comprovante' : 'Enviar comprovante'}</button>}
          </>
        )}
        {aberto && !mostrarNome && !comprovante && (
          <button className="link vermelho-texto" disabled={ocupado} onClick={() => { if (confirm(`Cancelar o pedido de ${moeda(v.valor)}?`)) agir(() => cancelarVale(v.id)); }}>
            Cancelar pedido
          </button>
        )}
      </div>
    </div>
  );
}

/** Pedido de vale. Com "antigo", registra um vale que já foi pago: pede a data, a forma e o comprovante do pagamento. */
function PedirVale({ ov, pericias, inicial, antigo, aoPedir, aoCancelar }: {
  ov: OpcoesVales; pericias: Pericia[]; inicial: string; antigo?: boolean; aoPedir: (aviso: string) => void; aoCancelar: () => void;
}) {
  const abertas = pericias.filter((p) => p.situacao !== 'cancelada');
  const [motivo, setMotivo] = useState('pericia');
  // '' = nenhuma escolhida; 'nova' = cadastrar agora
  const [periciaId, setPericiaId] = useState(inicial || (abertas.length ? '' : 'nova'));
  const [valor, setValor] = useState('');
  const [descricao, setDescricao] = useState('');
  const [pagoEm, setPagoEm] = useState('');
  const [forma, setForma] = useState('pix');
  const [itens, setItens] = useState<Item[]>([]);
  const comComprovante = antigo && !!ov.formasComComprovante?.includes(forma);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [rascunhoPericia, setRascunhoPericia] = useState(() => periciaVazia(ov));

  const enviar = async () => {
    setErro('');
    const n = lerValor(valor);
    if (!(n > 0)) return setErro('Informe o valor do vale.');
    if (motivo === 'pericia' && !periciaId) return setErro('Escolha a perícia ou cadastre uma nova.');
    if (motivo !== 'pericia' && !descricao.trim()) return setErro('Escreva para que é o dinheiro.');
    if (antigo && !pagoEm) return setErro('Informe a data em que o vale foi pago.');
    if (antigo && pagoEm > hoje()) return setErro('A data do pagamento não pode ser depois de hoje.');
    setOcupado(true);
    try {
      let id = periciaId;
      if (motivo === 'pericia' && id === 'nova') {
        const msg = conferirPericia(rascunhoPericia);
        if (msg) throw new Error(msg);
        id = (await criarPericia(rascunhoPericia)).id;
        setPericiaId(id); // se o vale falhar, não cadastra a perícia de novo
      }
      const vale = await pedirVale({ motivo, periciaId: motivo === 'pericia' ? id : undefined, valor, descricao, ...(antigo ? { antigo, pagoEm: pagoEm, formaPagamento: forma } : {}) });
      let aviso = !antigo ? 'Pedido enviado ao escritório. Acompanhe aqui a aprovação e o pagamento.'
        : vale.situacao === 'pago' ? 'Vale antigo registrado.' : 'Vale antigo registrado. Falta o escritório confirmar.';
      if (comComprovante && itens.length) {
        // O vale já está registrado: se o comprovante falhar, a pessoa manda de novo pelo cartão do vale
        try { await mandarComprovante(vale.id, itens); } catch (x: any) { aviso += ` O comprovante não foi enviado (${x.message}) Toque em "Enviar comprovante" no vale.`; }
      }
      aoPedir(aviso);
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setOcupado(false);
    }
  };

  const escolhida = pericias.find((p) => p.id === periciaId);
  return (
    <Secao titulo={antigo ? 'Registrar vale antigo' : 'Pedir vale'}>
      {antigo && <p className="mudo">Para dinheiro que você já recebeu antes de usar o app. O escritório só confirma: não é um novo pedido.</p>}
      <label className="rotulo">Para quê?</label>
      <div className="chips">
        {ov.motivos.map((m) => <Chip key={m.valor} rotulo={m.rotulo} ativo={motivo === m.valor} onClick={() => setMotivo(m.valor)} />)}
      </div>

      {motivo === 'pericia' && (
        <>
          <label className="rotulo">Qual perícia?</label>
          {escolhida && !abertas.includes(escolhida) && <p className="texto">{descrever(escolhida, ov)}</p>}
          <div className="lista-escolha">
            {abertas.map((p) => (
              <button type="button" key={p.id} className={`escolha${periciaId === p.id ? ' ativo' : ''}`} onClick={() => setPericiaId(p.id)}>{descrever(p, ov)}</button>
            ))}
            <button type="button" className={`escolha${periciaId === 'nova' ? ' ativo' : ''}`} onClick={() => setPericiaId('nova')}>+ Cadastrar nova perícia</button>
          </div>
          {periciaId === 'nova' && (
            <div className="caixa-interna">
              <CamposPericia ov={ov} valor={rascunhoPericia} aoMudar={setRascunhoPericia} />
            </div>
          )}
        </>
      )}

      <label className="rotulo">Valor (R$) *</label>
      <input className="campo" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" />
      {antigo && (
        <>
          <label className="rotulo">Quando foi pago? *</label>
          <input className="campo" type="date" max={hoje()} value={pagoEm} onChange={(e) => setPagoEm(e.target.value)} />
          <label className="rotulo">Como foi pago?</label>
          <div className="chips">
            {ov.formasPagamento.map((f) => <Chip key={f.valor} rotulo={f.rotulo} ativo={forma === f.valor} onClick={() => setForma(f.valor)} />)}
          </div>
          {comComprovante && <EscolherComprovante itens={itens} aoMudar={setItens} ocupado={ocupado} />}
        </>
      )}
      <label className="rotulo">Descrição{motivo === 'pericia' ? '' : ' *'}</label>
      <textarea className="campo area" value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: passagem de ida e volta e lanche do cliente" />
      {!!erro && <p className="erro junto">{erro}</p>}
      <button className="botao" disabled={ocupado} onClick={enviar}>{ocupado ? 'Enviando…' : antigo ? 'Registrar vale' : 'Enviar pedido'}</button>
      <button type="button" className="link centralizado" onClick={aoCancelar}>Cancelar</button>
    </Secao>
  );
}

// ---------------------------------------------------------------- perícias

type RascunhoPericia = { clienteNome: string; clienteCpf: string; tipo: string; data: string; hora: string; local: string };

const periciaVazia = (ov: OpcoesVales): RascunhoPericia => ({ clienteNome: '', clienteCpf: '', tipo: ov.tiposPericia[0]?.valor || 'medica', data: hoje(), hora: '', local: '' });

function conferirPericia(p: RascunhoPericia): string {
  if (p.clienteNome.trim().length < 3) return 'Informe o nome completo do cliente da perícia.';
  if (!p.data) return 'Informe a data da perícia.';
  return '';
}

const descrever = (p: Pericia, ov: OpcoesVales) => `${dataBr(p.data)}${p.hora ? ` ${p.hora}` : ''} · ${p.clienteNome} · ${rotulo(ov.tiposPericia, p.tipo)}`;

/** Campos da perícia. Sem aoSalvar, só edita o rascunho (dentro do pedido de vale). */
function CamposPericia({ ov, valor, aoMudar, aoSalvar, aoCancelar }: {
  ov: OpcoesVales; valor?: RascunhoPericia; aoMudar?: (p: RascunhoPericia) => void;
  aoSalvar?: (p: RascunhoPericia) => Promise<void>; aoCancelar?: () => void;
}) {
  const [proprio, setProprio] = useState(() => periciaVazia(ov));
  const p = valor || proprio;
  const mudar = (m: Partial<RascunhoPericia>) => (aoMudar || setProprio)({ ...p, ...m });
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const salvar = async () => {
    const msg = conferirPericia(p);
    if (msg) return setErro(msg);
    setErro(''); setOcupado(true);
    try { await aoSalvar!(p); } catch (e: any) { setErro(e.message); } finally { setOcupado(false); }
  };

  return (
    <>
      <label className="rotulo">Cliente (nome completo) *</label>
      <input className="campo" value={p.clienteNome} onChange={(e) => mudar({ clienteNome: e.target.value })} autoCapitalize="words" autoComplete="off" />
      <label className="rotulo">Tipo</label>
      <div className="chips">
        {ov.tiposPericia.map((t) => <Chip key={t.valor} rotulo={t.rotulo} ativo={p.tipo === t.valor} onClick={() => mudar({ tipo: t.valor })} />)}
      </div>
      <div className="linha">
        <div>
          <label className="rotulo">Data *</label>
          <input className="campo" type="date" value={p.data} onChange={(e) => mudar({ data: e.target.value })} />
        </div>
        <div>
          <label className="rotulo">Hora</label>
          <input className="campo" type="time" value={p.hora} onChange={(e) => mudar({ hora: e.target.value })} />
        </div>
      </div>
      <label className="rotulo">Local</label>
      <input className="campo" value={p.local} onChange={(e) => mudar({ local: e.target.value })} placeholder="Ex.: Agência do INSS de Bacabal" autoComplete="off" />
      {aoSalvar && (
        <>
          {!!erro && <p className="erro junto">{erro}</p>}
          <button className="botao" disabled={ocupado} onClick={salvar}>{ocupado ? 'Salvando…' : 'Salvar perícia'}</button>
          <button type="button" className="link centralizado" onClick={aoCancelar}>Cancelar</button>
        </>
      )}
    </>
  );
}

function CartaoPericia({ p, ov, aoMudar, aoPedirVale }: { p: Pericia; ov: OpcoesVales; aoMudar: () => void; aoPedirVale: () => void }) {
  const [editando, setEditando] = useState(false);
  const [situacao, setSituacao] = useState(p.situacao as string);
  const [perito, setPerito] = useState(p.perito || '');
  const [obs, setObs] = useState(p.observacoes || '');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const t = p.totais;

  const abrir = () => { setSituacao(p.situacao); setPerito(p.perito || ''); setObs(p.observacoes || ''); setErro(''); setEditando(true); };
  const salvar = async () => {
    setOcupado(true); setErro('');
    try { await alterarPericia(p.id, { situacao, perito, observacoes: obs }); setEditando(false); aoMudar(); } catch (e: any) { setErro(e.message); } finally { setOcupado(false); }
  };

  return (
    <div className="cartao">
      <div className="cartao-topo">
        <b className="texto uma-linha">{p.clienteNome}</b>
        <span className={`etiqueta ${CLASSE_PERICIA[p.situacao]}`}>{rotulo(ov.situacoesPericia, p.situacao)}</span>
      </div>
      <div className="mudo">{dataBr(p.data)}{p.hora ? ` às ${p.hora}` : ''} · {rotulo(ov.tiposPericia, p.tipo)}{p.local ? ` · ${p.local}` : ''}</div>
      <div className="mudo">Quem fez: {p.perito || 'não informado'} · Quem levou: {p.acompanhanteNome}</div>
      {t.vales > 0 && (
        <div className="mudo">
          Gasto: <b>{moeda(t.gasto)}</b>{t.emAberto > 0 ? ` · ${moeda(t.emAberto)} pedido` : ''}{t.solicitantes.length ? ` · pediu: ${t.solicitantes.join(', ')}` : ''}
        </div>
      )}
      {!!p.observacoes && !editando && <div className="mudo">{p.observacoes}</div>}

      {editando && (
        <div className="junto-form">
          <label className="rotulo">Como foi?</label>
          <div className="chips">
            {ov.situacoesPericia.map((s) => <Chip key={s.valor} rotulo={s.rotulo} ativo={situacao === s.valor} onClick={() => setSituacao(s.valor)} />)}
          </div>
          <label className="rotulo">Quem fez a perícia (perito ou assistente social)</label>
          <input className="campo" value={perito} onChange={(e) => setPerito(e.target.value)} placeholder="Ex.: Dr. Carlos Mendes" autoCapitalize="words" autoComplete="off" />
          <label className="rotulo">Observações</label>
          <textarea className="campo area" value={obs} onChange={(e) => setObs(e.target.value)} />
        </div>
      )}
      {!!erro && <p className="erro junto">{erro}</p>}
      <div className="cartao-links">
        {editando ? (
          <>
            <button className="link" disabled={ocupado} onClick={salvar}>{ocupado ? 'Salvando…' : 'Salvar'}</button>
            <button className="link mudo-botao" onClick={() => setEditando(false)}>Cancelar</button>
          </>
        ) : (
          <>
            <button className="link" onClick={abrir}>Atualizar</button>
            {p.situacao !== 'cancelada' && <button className="link" onClick={aoPedirVale}>Pedir vale</button>}
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- peças

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return <section className="secao"><h2>{titulo}</h2>{children}</section>;
}

function Chip({ rotulo, ativo, onClick }: { rotulo: string; ativo: boolean; onClick: () => void }) {
  return <button type="button" className={`chip${ativo ? ' ativo' : ''}`} onClick={onClick}>{rotulo}</button>;
}
