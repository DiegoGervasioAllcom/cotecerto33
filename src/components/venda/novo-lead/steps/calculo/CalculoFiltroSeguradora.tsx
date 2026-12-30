// Filtro de seguradora da barra do Cálculo: botão com o visual de `.select-mini` que abre
// uma lista de marcação múltipla. Nenhuma marcada = todas.
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { OpcaoSeguradora } from "./filtro-seguradora";

type Props = {
  opcoes: readonly OpcaoSeguradora[];
  selecionadas: readonly string[];
  onChange: (selecionadas: string[]) => void;
};

function rotuloBotao(selecionadas: readonly string[]) {
  if (selecionadas.length === 0) return "Seguradora · todas";
  if (selecionadas.length === 1) return selecionadas[0];
  return `${selecionadas.length} seguradoras`;
}

export function CalculoFiltroSeguradora({ opcoes, selecionadas, onChange }: Props) {
  function alternar(nome: string) {
    onChange(
      selecionadas.includes(nome)
        ? selecionadas.filter((s) => s !== nome)
        : [...selecionadas, nome],
    );
  }

  const rotulo = rotuloBotao(selecionadas);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="select-mini"
          aria-label={`Filtrar por seguradora: ${rotulo}`}
          style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
        >
          {rotulo}
          <svg width="12" height="12" aria-hidden="true">
            <use href="#i-chevron-down" />
          </svg>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Seguradoras que retornaram"
        style={{
          width: 240,
          maxHeight: 340,
          overflowY: "auto",
          padding: 8,
          background: "var(--white)",
          color: "var(--slate)",
          borderColor: "var(--border)",
        }}
      >
        {opcoes.map(({ nome, ofertas }) => {
          const marcada = selecionadas.includes(nome);
          // Sem oferta nos outros filtros: não dá para marcar, mas dá para desmarcar.
          const bloqueada = ofertas === 0 && !marcada;
          return (
            <label
              key={nome}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "6px 8px",
                fontSize: 13,
                cursor: bloqueada ? "not-allowed" : "pointer",
                opacity: ofertas === 0 ? 0.5 : 1,
              }}
            >
              <input
                type="checkbox"
                checked={marcada}
                disabled={bloqueada}
                onChange={() => alternar(nome)}
                style={{ width: "auto", margin: 0 }}
              />
              <span style={{ flex: 1 }}>{nome}</span>
              <span className="muted small">{ofertas}</span>
            </label>
          );
        })}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ width: "100%", marginTop: 4 }}
          disabled={selecionadas.length === 0}
          onClick={() => onChange([])}
        >
          Mostrar todas
        </button>
      </PopoverContent>
    </Popover>
  );
}
