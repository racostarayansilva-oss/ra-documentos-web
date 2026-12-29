// Escolher o comprovante de um vale: foto, galeria ou PDF, preparados como os documentos do envio.
import { useRef, useState, type ChangeEvent } from 'react';
import { paginasDoPdf, prepararFoto, type Item } from './pdf';

const novoId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

export function EscolherComprovante({ itens, aoMudar, ocupado }: { itens: Item[]; aoMudar: (i: Item[]) => void; ocupado: boolean }) {
  const [fase, setFase] = useState('');
  const [erro, setErro] = useState('');
  const camera = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const pdf = useRef<HTMLInputElement>(null);
  const parado = ocupado || !!fase;

  const adicionar = async (e: ChangeEvent<HTMLInputElement>, tipo: Item['tipo']) => {
    const arquivos = Array.from(e.target.files || []);
    e.target.value = ''; // para poder escolher o mesmo arquivo de novo
    if (!arquivos.length) return;
    setErro('');
    setFase(tipo === 'foto' ? 'Preparando fotos…' : 'Lendo PDF…');
    const novos: Item[] = [];
    try {
      for (const a of arquivos) {
        novos.push(tipo === 'foto'
          ? { id: novoId(), tipo, arquivo: await prepararFoto(a), nome: 'Foto', paginas: 1 }
          : { id: novoId(), tipo, arquivo: a, nome: a.name, paginas: await paginasDoPdf(a) });
      }
    } catch (x: any) {
      setErro(tipo === 'foto' ? x.message : 'Não foi possível abrir o PDF (arquivo com senha ou corrompido).');
    } finally {
      if (novos.length) aoMudar([...itens, ...novos]);
      setFase('');
    }
  };

  return (
    <div className="junto-form">
      <label className="rotulo">Comprovante do pagamento (foto ou PDF)</label>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => adicionar(e, 'foto')} />
      <input ref={galeria} type="file" accept="image/*" multiple hidden onChange={(e) => adicionar(e, 'foto')} />
      <input ref={pdf} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => adicionar(e, 'pdf')} />
      <div className="botoes-sec">
        <button type="button" className="botao-sec" disabled={parado} onClick={() => camera.current?.click()}>Tirar foto</button>
        <button type="button" className="botao-sec" disabled={parado} onClick={() => galeria.current?.click()}>Fotos</button>
        <button type="button" className="botao-sec" disabled={parado} onClick={() => pdf.current?.click()}>PDF</button>
      </div>
      {!!fase && <div className="fase"><div className="girando pequeno" />{fase}</div>}
      {!!erro && <p className="erro junto">{erro}</p>}
      {itens.map((it, i) => (
        <div key={it.id} className="item">
          <div className="item-nome">
            <div className="texto uma-linha">{i + 1}. {it.nome}</div>
            <div className="mudo">{it.paginas} página(s)</div>
          </div>
          <button type="button" className="icone vermelho" aria-label="Remover" disabled={parado} onClick={() => aoMudar(itens.filter((x) => x.id !== it.id))}>✕</button>
        </div>
      ))}
    </div>
  );
}
