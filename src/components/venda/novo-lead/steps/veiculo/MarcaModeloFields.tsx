import { useMarcaModeloManual } from "@/components/venda/novo-lead/useMarcaModeloManual";
import type { Form } from "@/components/venda/novo-lead/types";

type Props = {
  f: Form;
  up: <K extends keyof Form>(k: K, v: Form[K]) => void;
  marcas: { codigo: string; nome: string }[];
  modelos: { codigo: number; nome: string }[];
  catalogoErro: boolean;
  setMarcas: React.Dispatch<React.SetStateAction<{ codigo: string; nome: string }[]>>;
  setModelos: React.Dispatch<React.SetStateAction<{ codigo: number; nome: string }[]>>;
};

/** Marca e Modelo: selects da FIPE ou texto livre (modo manual). */
export function MarcaModeloFields({
  f,
  up,
  marcas,
  modelos,
  catalogoErro,
  setMarcas,
  setModelos,
}: Props) {
  const man = useMarcaModeloManual({ f, up, marcas, modelos, catalogoErro, setMarcas, setModelos });
  return (
    <>
      <div className="field-group">
        <label>
          Marca<span className="req">*</span>
        </label>
        {man.marcaTexto ? (
          <input
            className="input"
            value={man.nomeMarca}
            maxLength={150}
            aria-label="Marca"
            onChange={(e) => man.digitarMarca(e.target.value)}
            placeholder="Digite a marca"
          />
        ) : (
          <select
            className="input"
            value={f.marca}
            onChange={(e) => {
              up("marca", e.target.value);
              up("modelo", "");
            }}
          >
            <option value="">Selecione</option>
            {marcas.map((m) => (
              <option key={m.codigo} value={m.codigo}>
                {m.nome}
              </option>
            ))}
          </select>
        )}
        {!man.marcaTexto && (
          <button
            type="button"
            className="btn-link"
            style={{ padding: 0, font: "inherit", textDecoration: "underline" }}
            onClick={man.ativarManual}
          >
            Não encontrou? Digitar manualmente
          </button>
        )}
      </div>
      <div className="field-group full">
        <label>
          Modelo<span className="req">*</span>
        </label>
        {man.modeloTexto ? (
          <input
            className="input"
            value={man.nomeModelo}
            maxLength={150}
            aria-label="Modelo"
            onChange={(e) => man.digitarModelo(e.target.value)}
            placeholder="Digite o modelo"
          />
        ) : (
          <select
            className="input"
            value={f.modelo}
            onChange={(e) => up("modelo", e.target.value)}
            disabled={!f.marca}
          >
            <option value="">{f.marca ? "Selecione" : "Selecione a marca antes"}</option>
            {modelos.map((m) => (
              <option key={m.codigo} value={m.codigo}>
                {m.nome}
              </option>
            ))}
          </select>
        )}
      </div>
    </>
  );
}
