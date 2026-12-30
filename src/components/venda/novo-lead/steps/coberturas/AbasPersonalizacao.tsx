// Abas da personalização por seguradora (V12.3.7) — as 4 do protótipo V12;
// "Coberturas" e "Comissões" são funcionais, as outras aparecem desabilitadas.
// `ativa = null` = nenhuma aba aberta (bloco recolhido).
export type AbaPersonalizacao = "assist" | "cob" | "desc" | "com";

const ABAS: readonly [AbaPersonalizacao, string][] = [
  ["assist", "+ Assistências"],
  ["cob", "+ Coberturas"],
  ["desc", "% Descontos"],
  ["com", "+ Comissões"],
];

const FUNCIONAIS: readonly AbaPersonalizacao[] = ["cob", "com"];

export function AbasPersonalizacao({
  className = "",
  ativa = "cob",
  onChange,
}: {
  className?: string;
  ativa?: AbaPersonalizacao | null;
  onChange?: (aba: AbaPersonalizacao) => void;
}) {
  return (
    <div className={`toggle toggle-sub ${className}`.trim()}>
      {ABAS.map(([id, rotulo]) => {
        const func = FUNCIONAIS.includes(id);
        return (
          <button
            key={id}
            type="button"
            className={id === ativa ? "on" : ""}
            aria-pressed={id === ativa}
            disabled={!func}
            title={func ? undefined : "Em breve"}
            onClick={() => onChange?.(id)}
          >
            {rotulo}
            {func ? "" : " (em breve)"}
          </button>
        );
      })}
    </div>
  );
}
