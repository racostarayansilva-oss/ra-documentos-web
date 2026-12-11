// Rascunho do "Novo envio" guardado no próprio iPhone: o formulário e as fotos/PDFs continuam lá se a
// pessoa trocar de aba, fechar o app ou se o Safari recarregar a página (comum depois de abrir a câmera).
// É apagado depois do envio e ao sair da conta.
import type { Formulario } from './api';
import type { Item } from './pdf';

const CHAVE_FORM = 'ra-documentos-rascunho';
const BANCO = 'ra-documentos-web';
const TABELA = 'rascunho';

export function lerFormulario(): Partial<Formulario> | null {
  try {
    const s = localStorage.getItem(CHAVE_FORM);
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
}

export function guardarFormulario(f: Formulario) {
  try { localStorage.setItem(CHAVE_FORM, JSON.stringify(f)); } catch { /* sem espaço ou navegação privada */ }
}

function abrir(): Promise<IDBDatabase> {
  return new Promise((resolver, falhar) => {
    const r = indexedDB.open(BANCO, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(TABELA);
    r.onsuccess = () => resolver(r.result);
    r.onerror = () => falhar(r.error);
  });
}

async function operar<T>(modo: IDBTransactionMode, f: (t: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await abrir();
  try {
    return await new Promise<T>((resolver, falhar) => {
      const req = f(db.transaction(TABELA, modo).objectStore(TABELA));
      req.onsuccess = () => resolver(req.result as T);
      req.onerror = () => falhar(req.error);
    });
  } finally {
    db.close();
  }
}

export async function lerItens(): Promise<Item[]> {
  try {
    return (await operar<Item[] | undefined>('readonly', (t) => t.get('itens'))) || [];
  } catch {
    return [];
  }
}

export async function guardarItens(itens: Item[]) {
  try { await operar('readwrite', (t) => t.put(itens, 'itens')); } catch { /* sem espaço: segue só na memória */ }
}

export async function apagarRascunho() {
  try { localStorage.removeItem(CHAVE_FORM); } catch { /* nada a apagar */ }
  try { await operar('readwrite', (t) => t.delete('itens')); } catch { /* nada a apagar */ }
}
