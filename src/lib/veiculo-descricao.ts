import type { Form } from "@/components/venda/novo-lead/types";

type MarcaCat = { codigo: string; nome: string };
type ModeloCat = { codigo: number | string; nome: string };

/**
 * "<marca> <modelo> <ano>" usando os NOMES do catálogo. `Form.marca`/`Form.modelo`
 * guardam códigos; quando o nome não é encontrado o trecho é omitido (nunca o código cru).
 */
export function descricaoVeiculo(
  f: Pick<Form, "marca" | "modelo" | "anoModelo">,
  marcas: readonly MarcaCat[],
  modelos: readonly ModeloCat[],
): string {
  const marca = marcas.find((m) => m.codigo === f.marca)?.nome;
  const modelo = modelos.find((m) => String(m.codigo) === f.modelo)?.nome;
  // Sem marca nem modelo resolvidos, só o ano não descreve o veículo: devolve vazio (a tela mostra "—").
  if (!marca && !modelo) return "";
  return [marca, modelo, f.anoModelo]
    .map((p) => (p ?? "").trim())
    .filter(Boolean)
    .join(" ");
}
