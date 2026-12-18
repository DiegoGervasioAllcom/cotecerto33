import { ehSeguradoraPorto } from "@/lib/transmissao-porto";

function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/**
 * Forma de pagamento que a tela de cálculo seleciona por padrão (o vendedor ainda pode trocar):
 * grupo Porto → "Cartão Porto Bank" (nunca o "Terceiros", que exige dados do pagador); demais →
 * "Cartão de Crédito". Sem a forma preferida, cai na primeira da lista (que já vem só com preço).
 */
export function escolherGrupoPadrao<G extends { formaPagamento: string }>(
  seguradora: string,
  grupos: G[],
): G | undefined {
  const por = (teste: (forma: string) => boolean) =>
    grupos.find((g) => teste(normalizar(g.formaPagamento)));
  const credito = (f: string) => f.startsWith("cartao de credito");
  if (ehSeguradoraPorto(seguradora)) {
    const porto = por((f) => f.startsWith("cartao porto") && !f.includes("terceiros"));
    if (porto) return porto;
  }
  return por(credito) ?? grupos[0];
}
