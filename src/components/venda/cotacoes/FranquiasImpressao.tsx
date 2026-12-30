// "Franquia no documento" do modal "Imprimir cotação": para cada proposta
// selecionada com mais de uma franquia, escolhe qual sai no PDF (ou todas).
// Pedido do usuário; não existe no protótipo. A regra fica em
// `src/lib/franquia-impressao.ts`.
import {
  escolhaEfetiva,
  faixasImprimiveis,
  rotuloFaixa,
  type EscolhaFranquia,
} from "@/lib/franquia-impressao";
import type { DocSeguradoraOferta } from "@/lib/print";

export function FranquiasImpressao({
  propostas,
  escolhas,
  onEscolher,
}: {
  /** Só as propostas selecionadas para o documento. */
  propostas: DocSeguradoraOferta[];
  escolhas: Record<string, EscolhaFranquia>;
  onEscolher: (id: string, escolha: EscolhaFranquia) => void;
}) {
  const comEscolha = propostas.filter((p) => faixasImprimiveis(p.opcoes).length > 1);
  if (comEscolha.length === 0) return null;

  return (
    <>
      <div className="acc-sec-t">Franquia no documento</div>
      {comEscolha.map((p) => {
        const atual = escolhaEfetiva(p.opcoes, escolhas[p.id]);
        const nome = [p.marca ?? p.seguradora, p.planoNome].filter(Boolean).join(" · ");
        const opcoes: [EscolhaFranquia, string][] = [
          ...faixasImprimiveis(p.opcoes).map((i): [EscolhaFranquia, string] => [
            i,
            rotuloFaixa(p.opcoes[i], i),
          ]),
          ["todas", "Todas"],
        ];
        return (
          <div key={p.id} style={{ marginBottom: 10 }}>
            <div className="muted small" style={{ marginBottom: 5 }}>
              {nome}
            </div>
            <div className="pr-chips" role="group" aria-label={`Franquia de ${nome}`}>
              {opcoes.map(([valor, rotulo]) => (
                <button
                  type="button"
                  key={valor}
                  className={`pr-chip${atual === valor ? " on" : ""}`}
                  aria-pressed={atual === valor}
                  onClick={() => onEscolher(p.id, valor)}
                >
                  {rotulo}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}
