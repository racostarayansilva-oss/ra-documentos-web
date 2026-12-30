import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  aoMudarLogin, entrar as entrarApi, enviar, formasLogin, lerToken, textoFormas, listarEnvios, opcoes as buscarOpcoes, sair as sairApi, trocarSenha,
  type Andamento, type Envio, type FormasLogin, type Formulario, type Opcoes,
} from './api';
import Scanner from './Scanner';
import Vales from './Vales';
import { montarPdf, paginasDoPdf, prepararFoto, type Item } from './pdf';
import { aplicarMascara, mascaraCpf, mascaraTelefone } from './mascaras';
import { apagarRascunho, guardarFormulario, guardarItens, lerFormulario, lerItens } from './rascunho';

const formVazio = (corretor = ''): Formulario => ({
  situacao: '', clienteNome: '', clienteCpf: '', clienteTelefone: '', corretorNome: corretor,
  beneficio: '', numeroRequerimento: '', exigencia: '', observacoes: '',
});

const novoId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

async function sair() {
  await apagarRascunho();
  await sairApi();
}

// ---------------------------------------------------------------- raiz

export default function App() {
  const [logado, setLogado] = useState(() => !!lerToken());
  useEffect(() => aoMudarLogin(setLogado), []);
  return logado ? <Principal /> : <Login />;
}

function Centro({ children }: { children: ReactNode }) {
  return <div className="centro"><div className="caixa">{children}</div></div>;
}

function Carregando() {
  return <div className="centro"><div className="girando" aria-label="Carregando" /></div>;
}

// ---------------------------------------------------------------- login

function Login() {
  const [email, setEmail] = useState('');
  const [formas, setFormas] = useState<FormasLogin | null>(null);
  useEffect(() => { formasLogin().then(setFormas).catch(() => {}); }, []);
  const rotuloLogin = textoFormas(formas);
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);

  const entrar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    setCarregando(true);
    try { await entrarApi(email.trim(), senha); } catch (x: any) { setErro(x.message); } finally { setCarregando(false); }
  };

  return (
    <Centro>
      <form onSubmit={entrar}>
        <img className="logo" src="/app/logo-512.png" alt="RA Costa Advocacia & Consultoria" width={168} height={168} />
        <h1 className="centro-texto">RA Documentos</h1>
        <p className="mudo centro-texto">Entre com o {rotuloLogin.toLowerCase()} e a senha que o escritório te enviou.</p>
        <label className="rotulo" htmlFor="email">{rotuloLogin}</label>
        <input id="email" className="campo" type="text" spellCheck={false} autoCorrect="off" value={email} onChange={(e) => setEmail(e.target.value)} autoCapitalize="none" autoComplete="username" />
        <label className="rotulo" htmlFor="senha">Senha</label>
        <input id="senha" className="campo" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" />
        {!!erro && <p className="erro">{erro}</p>}
        <button className="botao" disabled={carregando || !email || !senha}>{carregando ? 'Entrando…' : 'Entrar'}</button>
        <DicaInstalar />
      </form>
    </Centro>
  );
}

/** No Safari (fora da Tela de Início), explica como instalar o app no iPhone. */
function DicaInstalar() {
  const instalado = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
  if (instalado) return null;
  return (
    <p className="dica">
      <b>Dica:</b> para usar como app, toque em <b>Compartilhar</b> (o quadrado com a seta) e depois em <b>Adicionar à Tela de Início</b>.
    </p>
  );
}

// ---------------------------------------------------------------- primeira senha

function TrocarSenha({ aoTrocar }: { aoTrocar: () => void }) {
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [confirma, setConfirma] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    if (nova.length < 8) return setErro('A nova senha precisa ter pelo menos 8 caracteres.');
    if (nova !== confirma) return setErro('As duas senhas novas não são iguais.');
    setSalvando(true);
    try { await trocarSenha(atual, nova); aoTrocar(); } catch (x: any) { setErro(x.message); } finally { setSalvando(false); }
  };

  return (
    <Centro>
      <form onSubmit={salvar}>
        <h1>Crie sua senha</h1>
        <p className="mudo">A senha que você recebeu é provisória. Escolha uma nova, com pelo menos 8 caracteres.</p>
        <label className="rotulo">Senha provisória</label>
        <input className="campo" type="password" value={atual} onChange={(e) => setAtual(e.target.value)} autoComplete="current-password" />
        <label className="rotulo">Nova senha</label>
        <input className="campo" type="password" value={nova} onChange={(e) => setNova(e.target.value)} autoComplete="new-password" />
        <label className="rotulo">Repita a nova senha</label>
        <input className="campo" type="password" value={confirma} onChange={(e) => setConfirma(e.target.value)} autoComplete="new-password" />
        {!!erro && <p className="erro">{erro}</p>}
        <button className="botao" disabled={salvando || !atual || !nova}>{salvando ? 'Salvando…' : 'Salvar senha'}</button>
        <button type="button" className="link centralizado" onClick={sair}>Sair</button>
      </form>
    </Centro>
  );
}

// ---------------------------------------------------------------- área logada

function Principal() {
  const [aba, setAba] = useState<'novo' | 'envios' | 'vales'>('novo');
  const [op, setOp] = useState<Opcoes | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(() => {
    setErro('');
    buscarOpcoes().then(setOp).catch((e) => setErro(e.message));
  }, []);
  useEffect(carregar, [carregar]);

  if (erro) {
    return (
      <Centro>
        <p className="erro">{erro}</p>
        <button className="botao" onClick={carregar}>Tentar de novo</button>
        <button className="link centralizado" onClick={sair}>Sair</button>
      </Centro>
    );
  }
  if (!op) return <Carregando />;
  if (op.trocarSenha) return <TrocarSenha aoTrocar={carregar} />;

  const fora = !op.pronto.drive || !op.pronto.ia;
  return (
    <div className="tela">
      <header className="cabecalho">
        <img className="logo-topo" src="/app/logo-192.png" alt="" width={44} height={44} />
        <div className="cabecalho-nome">
          <div className="marca">RA DOCUMENTOS</div>
          <div className="mudo uma-linha">{op.nome}{op.souCorretor ? ' · corretor' : ''}</div>
        </div>
        <button className="link" onClick={() => { if (confirm('Deseja sair do app? O rascunho do envio será apagado.')) sair(); }}>Sair</button>
      </header>
      <nav className="abas">
        <button className={`aba${aba === 'novo' ? ' ativa' : ''}`} onClick={() => setAba('novo')}>Novo envio</button>
        <button className={`aba${aba === 'envios' ? ' ativa' : ''}`} onClick={() => setAba('envios')}>Meus envios</button>
        <button className={`aba${aba === 'vales' ? ' ativa' : ''}`} onClick={() => setAba('vales')}>Vales</button>
      </nav>
      {fora && aba !== 'vales' && (
        <p className="erro margem">
          O servidor ainda não está pronto para receber documentos (falta configurar {[!op.pronto.drive && 'Google Drive', !op.pronto.ia && 'IA'].filter(Boolean).join(', ')}). Avise o escritório.
        </p>
      )}
      {/* As duas abas ficam montadas: trocar de aba não apaga o que já foi preenchido em "Novo envio" */}
      <main hidden={aba !== 'novo'}><NovoEnvio op={op} aoEnviar={() => setAba('envios')} /></main>
      <main hidden={aba !== 'envios'}><MeusEnvios ativa={aba === 'envios'} /></main>
      <main hidden={aba !== 'vales'}><Vales ativa={aba === 'vales'} /></main>
    </div>
  );
}

// ---------------------------------------------------------------- novo envio

function NovoEnvio({ op, aoEnviar }: { op: Opcoes; aoEnviar: () => void }) {
  const corretorPadrao = op.souCorretor ? op.nome : '';
  const [f, setF] = useState<Formulario>(() => {
    const r = lerFormulario();
    return { ...formVazio(corretorPadrao), ...(r || {}), ...(op.souCorretor ? { corretorNome: op.nome } : {}) };
  });
  const [itens, setItens] = useState<Item[]>([]);
  const [restaurado, setRestaurado] = useState(false);
  const [fase, setFase] = useState('');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const topo = useRef<HTMLDivElement>(null);
  // '' = câmera; id = abre a página para ver e editar
  const [scanner, setScanner] = useState<string | null>(null);
  const entradaCamera = useRef<HTMLInputElement>(null);
  const entradaGaleria = useRef<HTMLInputElement>(null);
  const entradaPdf = useRef<HTMLInputElement>(null);

  const mudar = (m: Partial<Formulario>) => setF((x) => ({ ...x, ...m }));
  const totalPaginas = itens.reduce((t, i) => t + i.paginas, 0);
  const sugestoes = useMemo(() => {
    const q = f.corretorNome.trim().toLowerCase();
    return op.corretores.filter((c) => !q || c.toLowerCase().includes(q)).filter((c) => c !== f.corretorNome).slice(0, 6);
  }, [f.corretorNome, op.corretores]);

  // Rascunho: recupera as fotos/PDFs guardados e guarda cada mudança
  useEffect(() => {
    lerItens().then((x) => { if (x.length) setItens(x); setRestaurado(true); });
  }, []);
  useEffect(() => { guardarFormulario(f); }, [f]);
  useEffect(() => { if (restaurado) guardarItens(itens); }, [itens, restaurado]);

  const subir = () => topo.current?.scrollIntoView({ behavior: 'smooth' });

  const adicionarFotos = async (arquivos: File[]) => {
    setFase('Preparando fotos…');
    const novas: Item[] = [];
    try {
      for (let i = 0; i < arquivos.length; i++) {
        if (arquivos.length > 1) setFase(`Preparando fotos… ${i + 1}/${arquivos.length}`);
        novas.push({ id: novoId(), tipo: 'foto', arquivo: await prepararFoto(arquivos[i]), nome: 'Foto', paginas: 1 });
      }
    } catch (e: any) {
      alert(e.message);
    } finally {
      if (novas.length) setItens((x) => [...x, ...novas]);
      setFase('');
    }
  };

  const adicionarPdfs = async (arquivos: File[]) => {
    setFase('Lendo PDF…');
    const novos: Item[] = [];
    try {
      for (const a of arquivos) {
        try {
          novos.push({ id: novoId(), tipo: 'pdf', arquivo: a, nome: a.name, paginas: await paginasDoPdf(a) });
        } catch {
          alert(`Não foi possível abrir ${a.name} (arquivo com senha ou corrompido).`);
        }
      }
    } finally {
      if (novos.length) setItens((x) => [...x, ...novos]);
      setFase('');
    }
  };

  /** Lê os arquivos escolhidos e limpa a entrada (para poder escolher o mesmo arquivo de novo). */
  const escolhidos = (e: ChangeEvent<HTMLInputElement>, usar: (a: File[]) => void) => {
    const a = Array.from(e.target.files || []);
    e.target.value = '';
    if (a.length) usar(a);
  };

  const mover = (i: number, d: -1 | 1) => setItens((x) => {
    const y = [...x];
    const j = i + d;
    if (j < 0 || j >= y.length) return x;
    [y[i], y[j]] = [y[j], y[i]];
    return y;
  });

  /** Na revisão aparecem só as fotos: troca de lugar com a foto vizinha, pulando os PDFs. */
  const moverPagina = (id: string, d: -1 | 1) => setItens((x) => {
    const i = x.findIndex((y) => y.id === id);
    let j = i + d;
    while (x[j] && x[j].tipo !== 'foto') j += d;
    if (i < 0 || !x[j]) return x;
    const y = [...x];
    [y[i], y[j]] = [y[j], y[i]];
    return y;
  });

  const validar = (): string => {
    if (!f.situacao) return 'Escolha a situação do envio.';
    if (f.clienteNome.trim().length < 3) return 'Informe o nome completo do cliente.';
    if (f.clienteCpf && f.clienteCpf.replace(/\D/g, '').length !== 11) return 'CPF incompleto.';
    if (f.clienteTelefone && f.clienteTelefone.replace(/\D/g, '').length < 10) return 'Telefone incompleto: informe o DDD e o número.';
    if (!f.corretorNome.trim()) return 'Informe o corretor.';
    if (f.situacao === 'cumprimento_exigencia' && !f.exigencia.trim()) return 'Descreva a exigência do INSS.';
    if (!itens.length) return 'Adicione as fotos ou PDFs dos documentos.';
    return '';
  };

  const enviarTudo = async () => {
    const msg = validar();
    setErro(msg);
    setAviso('');
    if (msg) return subir();
    try {
      setFase('Montando o arquivo…');
      const pdf = await montarPdf(itens, (feito, total) => setFase(`Montando o arquivo… ${feito}/${total}`));
      const mb = pdf.size / 1048576;
      if (mb > op.limiteMb) throw new Error(`O arquivo ficou com ${mb.toFixed(1)} MB e o limite é ${op.limiteMb} MB. Divida os documentos em dois envios.`);
      setFase(`Enviando ${mb.toFixed(1)} MB…`);
      await enviar(pdf, f, (p) => setFase(`Enviando ${mb.toFixed(1)} MB… ${Math.round(p * 100)}%`));
      setItens([]);
      setF(formVazio(corretorPadrao));
      await apagarRascunho();
      setAviso('A documentação chegou ao escritório. A separação e o dossiê ficam prontos em alguns minutos: acompanhe em "Meus envios".');
      aoEnviar();
    } catch (e: any) {
      setErro(e.message || String(e));
      subir();
    } finally {
      setFase('');
    }
  };

  const ocupado = !!fase;

  return (
    <div className="conteudo">
      <div ref={topo} />
      {!!erro && <p className="erro">{erro}</p>}
      {!!aviso && <p className="sucesso">{aviso}</p>}

      <Secao titulo="1. Situação">
        <div className="chips">
          {op.situacoes.map((x) => <Chip key={x.valor} rotulo={x.rotulo} ativo={f.situacao === x.valor} grande onClick={() => mudar({ situacao: x.valor })} />)}
        </div>
      </Secao>

      <Secao titulo="2. Cliente">
        <label className="rotulo">Nome completo *</label>
        <input className="campo" value={f.clienteNome} onChange={(e) => mudar({ clienteNome: e.target.value })} autoCapitalize="words" autoComplete="off" />
        <div className="linha">
          <div>
            <label className="rotulo">CPF</label>
            <input className="campo" value={f.clienteCpf} inputMode="numeric" maxLength={14} placeholder="000.000.000-00" autoComplete="off"
              onChange={(e) => mudar({ clienteCpf: aplicarMascara(f.clienteCpf, e.target.value, mascaraCpf) })} />
          </div>
          <div>
            <label className="rotulo">Telefone</label>
            <input className="campo" type="tel" value={f.clienteTelefone} inputMode="tel" maxLength={15} placeholder="(00) 00000-0000" autoComplete="off"
              onChange={(e) => mudar({ clienteTelefone: aplicarMascara(f.clienteTelefone, e.target.value, mascaraTelefone) })} />
          </div>
        </div>
        <label className="rotulo">Benefício</label>
        <div className="chips">
          {op.beneficios.map((x) => <Chip key={x.valor} rotulo={x.rotulo} ativo={f.beneficio === x.valor} onClick={() => mudar({ beneficio: f.beneficio === x.valor ? '' : x.valor })} />)}
        </div>
      </Secao>

      <Secao titulo="3. Corretor">
        {op.souCorretor ? (
          <p className="texto">{op.nome}</p>
        ) : (
          <>
            <input className="campo" value={f.corretorNome} onChange={(e) => mudar({ corretorNome: e.target.value })} placeholder="Nome do corretor" autoCapitalize="words" autoComplete="off" />
            {sugestoes.length > 0 && (
              <div className="chips">{sugestoes.map((c) => <Chip key={c} rotulo={c} ativo={false} onClick={() => mudar({ corretorNome: c })} />)}</div>
            )}
          </>
        )}
      </Secao>

      {!!f.situacao && f.situacao !== 'envio_inicial' && (
        <Secao titulo="4. INSS">
          <label className="rotulo">Número do requerimento / protocolo</label>
          <input className="campo" value={f.numeroRequerimento} inputMode="numeric" onChange={(e) => mudar({ numeroRequerimento: e.target.value })} autoComplete="off" />
          {f.situacao === 'cumprimento_exigencia' && (
            <>
              <label className="rotulo">O que o INSS pediu? *</label>
              <textarea className="campo area" value={f.exigencia} onChange={(e) => mudar({ exigencia: e.target.value })} placeholder="Copie aqui o texto da exigência" />
            </>
          )}
        </Secao>
      )}

      <Secao titulo="Observações">
        <textarea className="campo area" value={f.observacoes} onChange={(e) => mudar({ observacoes: e.target.value })} placeholder="Algo que o escritório precisa saber (opcional)" />
      </Secao>

      <Secao titulo={`Documentos${itens.length ? ` · ${totalPaginas} página(s)` : ''}`}>
        <p className="mudo">Use o scanner para as folhas de papel. Pode misturar páginas escaneadas, fotos e PDFs, em qualquer ordem: o escritório separa cada documento.</p>

        <input ref={entradaCamera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => escolhidos(e, adicionarFotos)} />
        <input ref={entradaGaleria} type="file" accept="image/*" multiple hidden onChange={(e) => escolhidos(e, adicionarFotos)} />
        <input ref={entradaPdf} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => escolhidos(e, adicionarPdfs)} />

        <button className="botao-scanner" disabled={ocupado} onClick={() => setScanner('')}>
          Escanear documento
          <span>Escaneia sozinho: acha as bordas, corta, endireita e tira as sombras</span>
        </button>
        <div className="botoes-sec">
          <button className="botao-sec" disabled={ocupado} onClick={() => entradaCamera.current?.click()}>Tirar foto</button>
          <button className="botao-sec" disabled={ocupado} onClick={() => entradaGaleria.current?.click()}>Fotos</button>
          <button className="botao-sec" disabled={ocupado} onClick={() => entradaPdf.current?.click()}>PDF</button>
        </div>
        {scanner !== null && (
          <Scanner paginas={itens.filter((x) => x.tipo === 'foto')} inicial={scanner || undefined} aoFechar={() => setScanner(null)}
            aoAdicionar={(p) => {
              const id = novoId();
              setItens((x) => [...x, { ...p, id, tipo: 'foto', nome: 'Página escaneada', paginas: 1 }]);
              return id;
            }}
            aoTrocar={(id, p) => setItens((x) => x.map((y) => (y.id === id ? { ...y, ...p } : y)))}
            aoExcluir={(id) => setItens((x) => x.filter((y) => y.id !== id))}
            aoMover={moverPagina} />
        )}
        <details className="dica">
          <summary>Prefere o scanner do iPhone?</summary>
          No app <b>Notas</b>, toque no clipe (ou na câmera) e em <b>Escanear Documentos</b>: o iPhone corta e endireita as folhas sozinho.
          Depois toque em Compartilhar, <b>Salvar em Arquivos</b>, e anexe aqui pelo botão <b>PDF</b>.
        </details>

        {itens.map((it, i) => (
          <div key={it.id} className="item">
            {it.tipo === 'foto' ? (
              <button className="item-abrir" disabled={ocupado} onClick={() => setScanner(it.id)}>
                <Miniatura arquivo={it.arquivo} />
                <span className="item-nome">
                  <span className="texto uma-linha">{i + 1}. {it.nome}</span>
                  <span className="ver">Ver e editar</span>
                </span>
              </button>
            ) : (
              <>
                <div className="miniatura pdf">PDF</div>
                <div className="item-nome">
                  <div className="texto uma-linha">{i + 1}. {it.nome}</div>
                  <div className="mudo">{it.paginas} página(s)</div>
                </div>
              </>
            )}
            <button className="icone" aria-label="Subir" onClick={() => mover(i, -1)}>↑</button>
            <button className="icone" aria-label="Descer" onClick={() => mover(i, 1)}>↓</button>
            <button className="icone vermelho" aria-label="Remover" onClick={() => setItens((x) => x.filter((y) => y.id !== it.id))}>✕</button>
          </div>
        ))}
      </Secao>

      {ocupado && <div className="fase"><div className="girando pequeno" />{fase}</div>}
      <button className="botao" disabled={ocupado} onClick={enviarTudo}>Enviar para o escritório</button>
    </div>
  );
}

function Miniatura({ arquivo }: { arquivo: Blob }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const u = URL.createObjectURL(arquivo);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [arquivo]);
  return url ? <img className="miniatura" src={url} alt="" /> : <div className="miniatura" />;
}

// ---------------------------------------------------------------- envios

const ETAPAS: Record<Envio['etapa'], { rotulo: string; classe: string }> = {
  recebido: { rotulo: 'Na fila', classe: 'mudo' },
  salvando: { rotulo: 'Salvando no Drive', classe: 'ouro' },
  analisando: { rotulo: 'IA analisando', classe: 'ouro' },
  separando: { rotulo: 'Separando documentos', classe: 'ouro' },
  concluido: { rotulo: 'Documentos separados', classe: 'ok' },
  erro: { rotulo: 'Erro', classe: 'vermelho' },
};

function MeusEnvios({ ativa }: { ativa: boolean }) {
  const [envios, setEnvios] = useState<Envio[] | null>(null);
  const [erro, setErro] = useState('');
  const [atualizando, setAtualizando] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setEnvios(await listarEnvios());
      setErro('');
    } catch (e: any) {
      setErro(e.message);
    }
  }, []);

  // Recarrega toda vez que a aba é aberta (ela fica montada para não perder o rascunho do outro lado)
  useEffect(() => { if (ativa) carregar(); }, [ativa, carregar]);
  const andamento = envios?.some((e) => e.etapa !== 'concluido' && e.etapa !== 'erro');
  useEffect(() => {
    if (!andamento || !ativa) return;
    const t = setInterval(carregar, 8000);
    return () => clearInterval(t);
  }, [andamento, ativa, carregar]);

  return (
    <div className="conteudo">
      <button className="botao-sec atualizar" disabled={atualizando} onClick={async () => { setAtualizando(true); await carregar(); setAtualizando(false); }}>
        {atualizando ? 'Atualizando…' : 'Atualizar'}
      </button>
      {!!erro && <p className="erro">{erro}</p>}
      {envios === null && !erro && <div className="girando" />}
      {envios?.length === 0 && <p className="mudo">Nenhum envio ainda.</p>}
      {envios?.map((e) => {
        const a = e.andamento;
        // Enquanto os documentos são separados (ou deu erro), mostra isso; depois, o status do processo
        const et = a && (a.viaRotulo || e.etapa === 'concluido') ? { rotulo: a.rotulo, classe: a.tom } : ETAPAS[e.etapa] || ETAPAS.recebido;
        return (
          <div key={e.id} className="cartao">
            <div className="cartao-topo">
              <b className="texto uma-linha">{e.clienteNome}</b>
              <span className={`etiqueta ${et.classe}`}>{et.rotulo}</span>
            </div>
            <div className="mudo">
              {new Date(e.criadoEm).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · {e.paginas} pág. · {e.corretorNome}
            </div>
            {!!a?.viaRotulo && <Processo a={a} />}
            {e.etapa === 'erro' && !!e.erro && <p className="erro junto">{e.erro}</p>}
            {e.etapa === 'concluido' && (
              <>
                {!!(e.resumoAnalise ?? (a ? '' : e.resumo)) && <p className="texto resumo">{e.resumoAnalise ?? e.resumo}</p>}
                {!!e.documentosFaltando?.length && <div className="mudo">Falta: {e.documentosFaltando.join('; ')}</div>}
                <div className="mudo">{e.arquivos?.length || 0} documento(s) separado(s)</div>
              </>
            )}
            <div className="cartao-links">
              {!!e.pastaLink && <a className="link" href={e.pastaLink} target="_blank" rel="noopener noreferrer">Abrir pasta</a>}
              {!!e.dossieLink && <a className="link" href={e.dossieLink} target="_blank" rel="noopener noreferrer">Ver dossiê</a>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Protocolo, observação do escritório e histórico do processo. */
function Processo({ a }: { a: Andamento }) {
  return (
    <div className="caixa-interna">
      <div className="texto">{a.viaRotulo}</div>
      <div className="mudo">Protocolado em {a.protocoladoEm!.split('-').reverse().join('/')}{a.numero ? ` · nº ${a.numero}` : ''}</div>
      {!!a.observacao && <p className={`texto observacao${a.tom === 'vermelho' ? ' vermelho-texto' : ''}`}>{a.observacao}</p>}
      {a.historico.length > 1 && (
        <details>
          <summary className="link">Ver histórico</summary>
          {[...a.historico].reverse().map((h, i) => (
            <div key={i} className="passo">
              <div className="texto">{h.texto}</div>
              {!!h.observacao && <div className="texto observacao">{h.observacao}</div>}
              <div className="mudo">{new Date(h.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- peças

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="secao">
      <h2>{titulo}</h2>
      {children}
    </section>
  );
}

function Chip({ rotulo, ativo, onClick, grande }: { rotulo: string; ativo: boolean; onClick: () => void; grande?: boolean }) {
  return <button type="button" className={`chip${ativo ? ' ativo' : ''}${grande ? ' grande' : ''}`} onClick={onClick}>{rotulo}</button>;
}
