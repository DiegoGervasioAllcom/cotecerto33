// Qual franquia (faixa de `opcoes`) de cada proposta sai no documento impresso,
// e os preços de cada faixa. Funções puras, usadas pelo gerador do documento
// (`print.ts`), pelos adaptadores (`doc-dados.ts`) e pelo modal de impressão.

/** Campos de uma faixa que interessam aqui (`DocOpcaoOferta` satisfaz). */
type Faixa = {
  tipo?: string | null;
  franquia?: string | null;
  avista?: string | null;
  parcelasOpcoes?: string[] | null;
};

/** Índice em `opcoes` da faixa escolhida, ou todas. */
export type EscolhaFranquia = number | "todas";

const TEM_VALOR = /\d,\d{2}/;
const E_VISTA = /(?:^|\s)((?:[àa]\s*vista|1\s*x)\b.*)$/i;
const TEM_PARCELA = /(?:^|\D)(?:[2-9]|1\d)\s*x\b/i;

/** Trecho do à vista num texto de parcelas; "12x de R$ Y ou à vista R$ X" devolve o de X. */
function trechoAvista(texto: string): string | null {
  // Corta antes da primeira parcela, para nunca ler o valor dela como à vista.
  const trecho = E_VISTA.exec(texto)?.[1].split(TEM_PARCELA)[0];
  if (!trecho) return null;
  if (TEM_VALOR.test(trecho)) return trecho;
  // Valor antes do rótulo ("R$ X à vista"): só serve se não houver parcela no meio.
  return TEM_VALOR.test(texto) && !TEM_PARCELA.test(texto) ? texto : null;
}

/**
 * Texto da parcela `n` (1 = à vista) da faixa, ou `null`. O à vista pode vir só
 * na lista de parcelas ("à vista R$ 3.193,82", caso da Suhai), e o "Nx" pode
 * vir depois de outro valor ("à vista R$ X 12x sem juros de R$ Y"): por isso o
 * texto devolvido começa na própria parcela.
 */
export function textoParcela(op: Faixa, n: number): string | null {
  const textos = op.parcelasOpcoes ?? [];
  if (n === 1) {
    if (op.avista && TEM_VALOR.test(op.avista)) return op.avista;
    for (const t of textos) {
      const trecho = trechoAvista(t);
      if (trecho) return trecho;
    }
    // Sem centavos só vale com "R$": o portal também manda aviso com percentual aqui.
    return op.avista && /R\$\s*\d/.test(op.avista) ? op.avista : null;
  }
  const parcela = new RegExp(`(?:^|\\D)(${n}\\s*x\\b.*)$`, "i");
  for (const t of textos) {
    const achado = parcela.exec(t)?.[1];
    if (achado) return achado;
  }
  return null;
}

const valorEmReais = (texto: string) => texto.match(/R\$\s*[\d.]+,\d{2}/)?.[0] ?? texto;

/** Preço à vista da faixa ("R$ 3.193,82"), ou `null`. */
export function precoAvista(op: Faixa): string | null {
  const texto = textoParcela(op, 1);
  return texto && valorEmReais(texto);
}

/** Preço para identificar a faixa: à vista ou, se só houver parcelado, "12x R$ 463,20". */
export function precoFaixa(op: Faixa): string | null {
  const avista = precoAvista(op);
  if (avista) return avista;
  for (let n = 12; n >= 2; n--) {
    const texto = textoParcela(op, n);
    if (texto && TEM_VALOR.test(texto)) return `${n}x ${valorEmReais(texto)}`;
  }
  return null;
}

/** Índices das faixas com preço; se nenhuma tem, todas (nunca some com dados). */
export function faixasImprimiveis(opcoes: readonly Faixa[]): number[] {
  const todas = opcoes.map((_, i) => i);
  const comPreco = todas.filter((i) => precoFaixa(opcoes[i]) !== null);
  return comPreco.length > 0 ? comPreco : todas;
}

/** Franquia que sai quando ninguém escolheu: a normal; sem ela, a primeira com preço. */
export function faixaPadrao(opcoes: readonly Faixa[]): number {
  const indices = faixasImprimiveis(opcoes);
  const normal = indices.find((i) =>
    /\bnormal\b/i.test(`${opcoes[i].tipo ?? ""} ${opcoes[i].franquia ?? ""}`),
  );
  return normal ?? indices[0] ?? 0;
}

/** Escolha válida para a proposta: sem escolha, ou apontando para faixa que não existe, usa a padrão. */
export function escolhaEfetiva(
  opcoes: readonly Faixa[],
  escolha: EscolhaFranquia | undefined,
): EscolhaFranquia {
  if (escolha === "todas") return escolha;
  return escolha !== undefined && faixasImprimiveis(opcoes).includes(escolha)
    ? escolha
    : faixaPadrao(opcoes);
}

/** Faixas que saem no documento, conforme a escolha. */
export function faixasEscolhidas<T extends Faixa>(
  opcoes: readonly T[],
  escolha: EscolhaFranquia | undefined,
): T[] {
  const efetiva = escolhaEfetiva(opcoes, escolha);
  const indices = efetiva === "todas" ? faixasImprimiveis(opcoes) : [efetiva];
  return indices.flatMap((i) => (opcoes[i] ? [opcoes[i]] : []));
}

/** `tipo` para exibição; "principal" é marcador interno do robô, não um nome. */
export function tipoExibicao(op: Faixa): string | null {
  const tipo = op.tipo?.trim();
  return tipo && tipo.toLowerCase() !== "principal" ? tipo : null;
}

/** Nome da faixa: "Normal 100% · R$ 6.560,00". */
export function rotuloFaixa(op: Faixa, indice: number): string {
  const franquia = op.franquia?.replace(/^\s*franquia\s*:\s*/i, "").trim();
  const rotulo = [tipoExibicao(op), franquia].filter(Boolean).join(" · ");
  return rotulo ? rotulo[0].toUpperCase() + rotulo.slice(1) : `Opção ${indice + 1}`;
}
