// Módulo compartilhado (cliente + servidor): sem dependências de servidor.
// Nome canônico aceito pela Quiver (seguro.seguradorasDisponiveis) a partir
// do nome exibido no app. Cobre os 12 canônicos + variações mais comuns;
// qualquer seguradora fora dessa lista não é enviada (a Quiver rejeitaria).
// R.12 (revisão form vs robô Quiver, 2026-08): o robô trata "hdi seguros fit"
// e "hdi seguros basico" como produtos DISTINTOS, mas o front só oferece
// "HDI" genérico na lista de seguradoras (mapeado abaixo sempre para
// "hdi seguros"). Não implementado agora — exige decisão de produto (qual
// variante o vendedor quer cotar, ou perguntar as duas?). Só documentado
// aqui para não perder o achado.
export const SEGURADORA_QUIVER: Record<string, string> = {
  aliro: "aliro",
  allianz: "allianz",
  azul: "azul",
  "azul seguros": "azul",
  bradesco: "bradesco",
  "bradesco auto": "bradesco",
  hdi: "hdi seguros",
  "hdi seguros": "hdi seguros",
  mapfre: "mapfre",
  porto: "porto",
  "porto seguro": "porto",
  suhai: "suhai",
  tokio: "tokio",
  yelum: "yelum",
};

/**
 * Quantas seguradoras o robô de fato consulta para a seleção salva — mesmo mapeamento
 * e filtro de moto do envio ao Quiver (`quiver.functions.ts`). 0 = sem seleção válida
 * (o robô consulta todas por padrão).
 */
export function contarSeguradorasConsultadas(
  sel: string[] | null | undefined,
  ramo: string | null | undefined,
): number {
  const ehMoto = ramo === "Moto";
  return (sel ?? [])
    .map((s) => SEGURADORA_QUIVER[s.trim().toLowerCase()])
    .filter((s): s is string => !!s && (!ehMoto || SEGURADORAS_MOTO.has(s))).length;
}

/**
 * Seguradoras que existem no portal para o item Moto (Mult Moto), mapeado ao vivo em
 * 08/10/2026. As demais não aparecem no formulário de moto do Quiver.
 */
export const SEGURADORAS_MOTO = new Set([
  "allianz",
  "mapfre",
  "tokio",
  "hdi seguros",
  "porto",
  "suhai",
]);

/** true quando a seguradora (qualquer grafia conhecida) existe para moto no portal. */
export function seguradoraAceitaMoto(nome: string): boolean {
  return SEGURADORAS_MOTO.has(SEGURADORA_QUIVER[nome.trim().toLowerCase()] ?? "");
}

/**
 * Seguradoras em que o portal Quiver deixa editar a comissão (aba "+ Comissões"). Remapeado ao
 * vivo em 16/12/2026: Porto (10220, o Itaú Tradicional 10225 e a MSIG 10210 — os cards da MSIG
 * voltam do robô como "porto") e Azul normal (10215). A Azul Assinatura (10223) segue travada em
 * 20, então a comissão da Azul vale só para a Azul normal. O Itaú Compacto (10226) não tem campo
 * de comissão no portal. A Pier tem campo, mas o app não a oferece (SEGURADORAS_SEM_ROBO).
 */
const COMISSAO_EDITAVEL = new Set([
  "aliro",
  "allianz",
  "azul",
  "bradesco",
  "hdi seguros",
  "mapfre",
  "porto",
  "suhai",
  "tokio",
  "yelum",
]);

export function comissaoEditavel(nome: string): boolean {
  return COMISSAO_EDITAVEL.has(nomeCanonicoSeguradora(nome));
}

/** Nome canônico do robô para um nome de exibição; sem mapa, devolve o nome aparado em minúsculas. */
export function nomeCanonicoSeguradora(nome: string): string {
  const k = nome.trim().toLowerCase();
  return SEGURADORA_QUIVER[k] ?? k;
}

/**
 * Escolhe, entre as linhas de ajuste de uma cotação, a da seguradora pedida
 * comparando pelo nome CANÔNICO (aceita linhas antigas gravadas com nome de
 * exibição, ex. "Porto"). Se houver duas que colapsam no mesmo canônico,
 * prefere a já gravada com a chave canônica exata.
 */
export function acharAjusteCanonico<T extends { seguradora: string }>(
  linhas: readonly T[],
  seguradora: string,
): T | null {
  const alvo = nomeCanonicoSeguradora(seguradora);
  const iguais = linhas.filter((l) => nomeCanonicoSeguradora(l.seguradora) === alvo);
  return iguais.find((l) => l.seguradora === alvo) ?? iguais[0] ?? null;
}

/**
 * Agrupa linhas por nome canônico; se duas colapsam no mesmo canônico, fica a
 * gravada com a chave canônica exata (a mesma regra da busca no servidor).
 */
export function agruparPorCanonico<T extends { seguradora: string }>(
  linhas: readonly T[],
): Record<string, T> {
  const out: Record<string, T> = {};
  for (const c of new Set(linhas.map((l) => nomeCanonicoSeguradora(l.seguradora)))) {
    const achada = acharAjusteCanonico(linhas, c);
    if (achada) out[c] = achada;
  }
  return out;
}
