// Conexão com o servidor do RA Documentos: o mesmo login e os mesmos envios do app Android.
// O app web fica no mesmo endereço do servidor (/app), então a API é chamada em /api.

const CHAVE = 'ra-documentos-token';
const ouvintes = new Set<(logado: boolean) => void>();

export function lerToken(): string | null {
  try { return localStorage.getItem(CHAVE); } catch { return null; }
}

function definirToken(t: string | null) {
  try {
    if (t) localStorage.setItem(CHAVE, t);
    else localStorage.removeItem(CHAVE);
  } catch { /* navegação privada: o login vale só enquanto a página estiver aberta */ }
  ouvintes.forEach((o) => o(!!t));
}

export function aoMudarLogin(f: (logado: boolean) => void) {
  ouvintes.add(f);
  return () => { ouvintes.delete(f); };
}

async function chamar<T>(caminho: string, init: RequestInit = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api/${caminho}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${lerToken() || ''}`, ...(init.headers || {}) },
    });
  } catch {
    throw new Error('Sem conexão com o servidor do escritório. Confira a internet.');
  }
  const j: any = await r.json().catch(() => ({}));
  if (r.status === 401 && caminho !== 'entrar') definirToken(null);
  if (!r.ok) throw new Error(j.erro || `Servidor respondeu ${r.status}`);
  return j as T;
}

export type FormasLogin = { email: boolean; telefone: boolean; usuario: boolean };

/** Formas de entrar liberadas no painel (pública: usada na tela de login). */
export const formasLogin = () => chamar<FormasLogin>('formas-login');

/** "E-mail, telefone ou usuário", só com as formas ligadas. */
export function textoFormas(f: FormasLogin | null): string {
  const nomes = f ? (['email', 'telefone', 'usuario'] as const).filter((k) => f[k]).map((k) => ({ email: 'e-mail', telefone: 'telefone', usuario: 'usuário' })[k]) : [];
  const t = nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} ou ${nomes[nomes.length - 1]}` : nomes[0] || 'e-mail, telefone ou usuário';
  return t[0].toUpperCase() + t.slice(1);
}

/** Entra com e-mail, telefone ou usuário (o servidor descobre qual é). */
export async function entrar(login: string, senha: string) {
  const r = await chamar<{ token: string }>('entrar', { method: 'POST', body: JSON.stringify({ login, senha }) });
  definirToken(r.token);
}

export async function sair() {
  await chamar('sair', { method: 'POST' }).catch(() => {});
  definirToken(null);
}

export const trocarSenha = (atual: string, nova: string) => chamar('senha', { method: 'POST', body: JSON.stringify({ atual, nova }) });

export interface Opcao { valor: string; rotulo: string }
export interface Opcoes {
  nome: string;
  papel: 'admin' | 'equipe' | 'corretor';
  souCorretor: boolean;
  trocarSenha: boolean;
  corretores: string[];
  situacoes: Opcao[];
  beneficios: Opcao[];
  limiteMb: number;
  pronto: { drive: boolean; ia: boolean };
}

export interface Andamento {
  status: string;
  rotulo: string;
  tom: 'mudo' | 'ouro' | 'ok' | 'vermelho';
  /** Só depois do protocolo */
  viaRotulo?: string;
  protocoladoEm?: string;
  numero?: string;
  observacao?: string;
  historico: { em: string; texto: string; observacao?: string }[];
}

export interface Envio {
  id: string;
  clienteNome: string;
  corretorNome: string;
  situacao: string;
  criadoEm: string;
  etapa: 'recebido' | 'salvando' | 'analisando' | 'separando' | 'concluido' | 'erro';
  erro?: string;
  paginas: number;
  pastaLink?: string;
  dossieLink?: string;
  arquivos?: { nome: string; link: string }[];
  resumo?: string;
  documentosFaltando?: string[];
  /** Status do processo. Falta nos envios complementares e no servidor antigo. */
  andamento?: Andamento;
  /** O resumo da IA sem a frase do status que o servidor põe em `resumo` para o app antigo */
  resumoAnalise?: string;
  autorNome: string;
}

export interface Formulario {
  situacao: string;
  clienteNome: string;
  clienteCpf: string;
  clienteTelefone: string;
  corretorNome: string;
  beneficio: string;
  numeroRequerimento: string;
  exigencia: string;
  observacoes: string;
}

export const opcoes = () => chamar<Opcoes>('opcoes');
export const listarEnvios = () => chamar<{ envios: Envio[] }>('envios').then((r) => r.envios);

/**
 * Envia o PDF montado com o formulário no cabeçalho X-RA-Envio (igual ao app Android).
 * Usa XMLHttpRequest para mostrar o progresso do envio, que o fetch não informa.
 */
export function enviar(pdf: Blob, dados: Formulario, aoProgredir?: (fracao: number) => void): Promise<{ id: string; paginas: number }> {
  return new Promise((resolver, falhar) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/envios');
    x.setRequestHeader('Authorization', `Bearer ${lerToken() || ''}`);
    x.setRequestHeader('Content-Type', 'application/pdf');
    x.setRequestHeader('X-RA-Envio', encodeURIComponent(JSON.stringify(dados)));
    x.timeout = 600_000;
    x.upload.onprogress = (e) => { if (e.lengthComputable) aoProgredir?.(e.loaded / e.total); };
    const caiu = () => falhar(new Error('A internet caiu durante o envio. Tente de novo (os documentos continuam no app).'));
    x.onerror = caiu;
    x.ontimeout = caiu;
    x.onload = () => {
      let j: any = {};
      try { j = JSON.parse(x.responseText); } catch { /* resposta sem JSON */ }
      if (x.status === 401) definirToken(null);
      if (x.status < 200 || x.status >= 300) return falhar(new Error(j.erro || `Servidor respondeu ${x.status}`));
      resolver(j);
    };
    x.send(pdf);
  });
}

// ---------------------------------------------------------------- vales e perícias

export interface OpcoesVales {
  /** id de quem está logado */
  eu: string;
  podeAprovar: boolean;
  tiposPericia: Opcao[];
  situacoesPericia: Opcao[];
  motivos: Opcao[];
  situacoesVale: Opcao[];
  formasPagamento: Opcao[];
  /** Formas que aceitam comprovante. Só vem do servidor que já conhece vale antigo e comprovante. */
  formasComComprovante?: string[];
}

export interface TotaisPericia { emAberto: number; pago: number; gasto: number; semPrestacao: number; vales: number; solicitantes: string[] }

export interface Pericia {
  id: string;
  clienteNome: string;
  clienteCpf?: string;
  tipo: string;
  data: string;
  hora?: string;
  local?: string;
  perito?: string;
  acompanhanteNome: string;
  situacao: 'agendada' | 'realizada' | 'faltou' | 'cancelada';
  observacoes?: string;
  totais: TotaisPericia;
}

export interface Vale {
  id: string;
  solicitanteId: string;
  solicitanteNome: string;
  criadoPorNome: string;
  valor: number;
  motivo: string;
  descricao?: string;
  periciaId?: string;
  pericia?: { id: string; clienteNome: string; data: string; tipo: string; situacao: string };
  situacao: 'pedido' | 'aprovado' | 'pago' | 'recusado' | 'cancelado';
  criadoEm: string;
  motivoRecusa?: string;
  pagoEm?: string;
  formaPagamento?: string;
  /** Lançado depois do pagamento: enquanto "pedido", espera o escritório confirmar */
  antigo?: boolean;
  comprovante?: { link: string; enviadoEm: string; enviadoPorNome: string };
  podeEnviarComprovante?: boolean;
  gasto?: number;
  prestacaoObs?: string;
}

export interface NovaPericia { clienteNome: string; clienteCpf?: string; tipo: string; data: string; hora?: string; local?: string; perito?: string; situacao?: string; observacoes?: string }

const postar = (corpo: unknown) => ({ method: 'POST', body: JSON.stringify(corpo) });

export const opcoesVales = () => chamar<OpcoesVales>('vales/opcoes');
export const listarVales = () => chamar<{ vales: Vale[] }>('vales').then((r) => r.vales);
export const listarPericias = () => chamar<{ pericias: Pericia[] }>('pericias').then((r) => r.pericias);
export const criarPericia = (p: NovaPericia) => chamar<Pericia>('pericias', postar(p));
export const alterarPericia = (id: string, p: Partial<NovaPericia>) => chamar<Pericia>(`pericias/${id}`, { method: 'PATCH', body: JSON.stringify(p) });
export const pedirVale = (v: { motivo: string; periciaId?: string; valor: string; descricao: string; antigo?: boolean; pagoEm?: string; formaPagamento?: string }) => chamar<Vale>('vales', postar(v));
export const cancelarVale = (id: string) => chamar<Vale>(`vales/${id}/cancelar`, postar({}));
export const prestarContas = (id: string, gasto: string, obs: string) => chamar<Vale>(`vales/${id}/prestar-contas`, postar({ gasto, obs }));

/** Envia o comprovante (PDF montado com as fotos ou PDFs escolhidos) de um vale pago por Pix ou transferência. */
export const enviarComprovante = (id: string, pdf: Blob) =>
  chamar<Vale>(`vales/${id}/comprovante`, { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: pdf });

/** 1234.5 → "R$ 1.234,50" */
export const moeda = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
/** "2026-12-20" → "20/12/2026" */
export const dataBr = (s?: string) => (s ? s.split('-').reverse().join('/') : '');
/** Valor digitado ("150,50", "1.234,56") → número; inválido → NaN. Igual ao servidor. */
export function lerValor(v: string): number {
  let s = v.replace(/R\$|\s/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}
