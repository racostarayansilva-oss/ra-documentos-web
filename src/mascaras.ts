// Máscaras dos campos: o texto guardado já fica formatado e o servidor só usa os números.

/** 000.000.000-00, no máximo 11 números. */
export function mascaraCpf(texto: string): string {
  const n = texto.replace(/\D/g, '').slice(0, 11);
  if (n.length <= 3) return n;
  if (n.length <= 6) return `${n.slice(0, 3)}.${n.slice(3)}`;
  if (n.length <= 9) return `${n.slice(0, 3)}.${n.slice(3, 6)}.${n.slice(6)}`;
  return `${n.slice(0, 3)}.${n.slice(3, 6)}.${n.slice(6, 9)}-${n.slice(9)}`;
}

/** (00) 00000-0000 para celular e (00) 0000-0000 para fixo, no máximo 11 números. */
export function mascaraTelefone(texto: string): string {
  const n = texto.replace(/\D/g, '').slice(0, 11);
  if (!n) return '';
  if (n.length <= 2) return `(${n}`;
  const ddd = `(${n.slice(0, 2)}) `;
  const resto = n.slice(2);
  if (resto.length <= 4) return ddd + resto;
  const corte = n.length === 11 ? 5 : 4;
  return `${ddd}${resto.slice(0, corte)}-${resto.slice(corte)}`;
}

/**
 * Aplica a máscara levando em conta o apagar: se a pessoa apagou só um ponto, hífen ou parêntese,
 * apaga também o número antes dele (senão a máscara recoloca o símbolo e o campo "empaca").
 */
export function aplicarMascara(anterior: string, novo: string, mascara: (t: string) => string): string {
  const so = (t: string) => t.replace(/\D/g, '');
  if (novo.length < anterior.length && so(novo) === so(anterior)) return mascara(so(novo).slice(0, -1));
  return mascara(novo);
}
