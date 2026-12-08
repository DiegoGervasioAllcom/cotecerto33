import { onlyDigits } from "@/lib/masks";
import { maskPlaca, maskAno, maskKm, maskCep } from "@/components/venda/novo-lead/masks";
import { UsoVeiculoFields } from "@/components/venda/novo-lead/steps/veiculo/UsoVeiculoFields";
import { DadosComplementaresFold } from "@/components/venda/novo-lead/steps/veiculo/DadosComplementaresFold";
import { AcessoriosFold } from "@/components/venda/novo-lead/steps/veiculo/AcessoriosFold";
import { BOTAO_BUSCAR_STYLE } from "@/components/venda/novo-lead/botaoBuscar";
import type { Form } from "@/components/venda/novo-lead/types";
import type { StatusPlaca } from "@/components/venda/novo-lead/hooks/useConsultaPlaca";
import { MarcaModeloFields } from "@/components/venda/novo-lead/steps/veiculo/MarcaModeloFields";
import type { PrecificadorFipe } from "@/lib/placa-decodificador";

type Props = {
  f: Form;
  up: <K extends keyof Form>(k: K, v: Form[K]) => void;
  erros: Record<string, string>;
  marcas: { codigo: string; nome: string }[];
  modelos: { codigo: number; nome: string }[];
  fipeValor: string;
  setFipeValor: (v: string) => void;
  /** Catálogo FIPE não carregou: libera marca/modelo em texto livre. */
  catalogoErro: boolean;
  onTentarCatalogo: () => void;
  setMarcas: React.Dispatch<React.SetStateAction<{ codigo: string; nome: string }[]>>;
  setModelos: React.Dispatch<React.SetStateAction<{ codigo: number; nome: string }[]>>;
  /** Integração de placa (useConsultaPlaca). */
  placaConsultando: boolean;
  placaStatus: StatusPlaca | null;
  placaVersoes: PrecificadorFipe[];
  onConsultarPlaca: (placa: string, opts?: { forcar?: boolean; reaplicar?: boolean }) => void;
  onEscolherVersao: (v: PrecificadorFipe) => void;
};

const brl = (v: number | null) =>
  v == null ? "" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const CORES_STATUS: Record<StatusPlaca["tipo"], string> = {
  ok: "var(--ok)",
  aviso: "var(--info)",
  erro: "var(--alert)",
};

export function StepVeiculo({
  f,
  up,
  erros,
  marcas,
  modelos,
  fipeValor,
  setFipeValor,
  catalogoErro,
  onTentarCatalogo,
  setMarcas,
  setModelos,
  placaConsultando,
  placaStatus,
  placaVersoes,
  onConsultarPlaca,
  onEscolherVersao,
}: Props) {
  return (
    <>
      <h2>Dados do Veículo</h2>
      <div className="sub">
        Marca / Modelo via Tabela FIPE. Valor sugerido aparece automaticamente.
      </div>
      {catalogoErro && (
        <div className="hint" role="alert" style={{ color: "var(--alert)", padding: "6px 0" }}>
          Não foi possível carregar a lista de marcas/modelos da FIPE. Você pode digitar marca e
          modelo manualmente e seguir com a cotação.{" "}
          <button type="button" className="btn btn-ghost btn-sm" onClick={onTentarCatalogo}>
            Tentar de novo
          </button>
        </div>
      )}
      <div className="wizard-grid">
        <div className="field-group">
          <label>Placa</label>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              className="input"
              style={{ flex: 1 }}
              value={f.placa}
              maxLength={8}
              onChange={(e) => up("placa", maskPlaca(e.target.value))}
              // A API de placa é paga: a consulta só ocorre pelo botão Buscar,
              // nunca ao sair do campo.
              placeholder="AAA0A00"
            />
            <button
              type="button"
              className="btn btn-yellow"
              style={BOTAO_BUSCAR_STYLE}
              disabled={placaConsultando || f.placa.replace(/[^A-Za-z0-9]/g, "").length < 7}
              onClick={() => onConsultarPlaca(f.placa, { reaplicar: true })}
            >
              {placaConsultando ? "Buscando…" : "Buscar"}
            </button>
          </div>
          {erros.placa && (
            <span className="hint" style={{ color: "var(--alert)", display: "block" }}>
              {erros.placa}
            </span>
          )}
          {placaConsultando && (
            <span className="hint" style={{ display: "block" }}>
              Consultando placa…
            </span>
          )}
          {!placaConsultando && placaStatus && (
            <span
              className="hint"
              style={{ color: CORES_STATUS[placaStatus.tipo], display: "block" }}
            >
              {placaStatus.texto}{" "}
              <button
                type="button"
                className="btn-link"
                // Sem o padding do .btn-link o link flui junto da mensagem em
                // vez de descer para uma linha própria e indentada.
                style={{ padding: 0, font: "inherit", textDecoration: "underline" }}
                onClick={() => onConsultarPlaca(f.placa, { forcar: true })}
              >
                Consultar novamente
              </button>
            </span>
          )}
        </div>
        <div className="field-group">
          <label>Chassi</label>
          <input
            className="input"
            value={f.chassi}
            maxLength={17}
            onChange={(e) => up("chassi", e.target.value.toUpperCase())}
            placeholder="17 caracteres"
          />
          {erros.chassi && (
            <span className="hint" style={{ color: "var(--alert)", display: "block" }}>
              {erros.chassi}
            </span>
          )}
        </div>
        {/* Versões FIPE da placa: logo abaixo da linha Placa/Chassi. */}
        {placaVersoes.length > 1 && (
          <div className="field-group full">
            <label>Versão do veículo (consulta da placa)</label>
            <div className="sub">
              A placa corresponde a mais de uma versão na FIPE. Escolha a correta para preencher
              marca, modelo e valor.
            </div>
            <div className="row" style={{ flexWrap: "wrap", gap: 8, paddingTop: 6 }}>
              {placaVersoes.map((v) => (
                <button
                  key={v.codigo || v.modelo}
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onEscolherVersao(v)}
                >
                  {v.modelo}
                  {v.valor != null ? ` · ${brl(v.valor)}` : ""}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="field-group">
          <label>
            Zero KM<span className="req">*</span>
          </label>
          <select
            className="input"
            value={f.zeroKmEscolhido ? (f.zeroKm ? "Sim" : "Não") : ""}
            onChange={(e) => {
              up("zeroKm", e.target.value === "Sim");
              up("zeroKmEscolhido", e.target.value !== "");
            }}
          >
            <option value="">Selecione</option>
            <option value="Sim">Sim</option>
            <option value="Não">Não</option>
          </select>
          {erros.zeroKmEscolhido && (
            <span className="hint" style={{ color: "var(--alert)", display: "block" }}>
              {erros.zeroKmEscolhido}
            </span>
          )}
        </div>
        {f.zeroKm && (
          <>
            <div className="field-group">
              <label>Data de saída da concessionária *</label>
              <input
                className="input"
                type="date"
                value={f.dataSaidaConcessionaria}
                onChange={(e) => up("dataSaidaConcessionaria", e.target.value)}
              />
            </div>
            <div className="field-group">
              <label>Odômetro (km) *</label>
              <input
                className="input"
                inputMode="numeric"
                value={f.odometro}
                onChange={(e) => up("odometro", onlyDigits(e.target.value))}
              />
            </div>
          </>
        )}
        <MarcaModeloFields
          f={f}
          up={up}
          marcas={marcas}
          modelos={modelos}
          catalogoErro={catalogoErro}
          setMarcas={setMarcas}
          setModelos={setModelos}
        />
        <div className="field-group">
          <label>
            Ano modelo<span className="req">*</span>
          </label>
          <input
            className="input"
            value={f.anoModelo}
            inputMode="numeric"
            onChange={(e) => up("anoModelo", maskAno(e.target.value))}
            placeholder="2024"
          />
        </div>
        <div className="field-group">
          <label>
            Ano fabricação<span className="req">*</span>
          </label>
          <input
            className="input"
            value={f.anoFab}
            inputMode="numeric"
            onChange={(e) => up("anoFab", maskAno(e.target.value))}
            placeholder="2023"
          />
          {erros.anoFab && (
            <span className="hint" style={{ color: "var(--alert)", display: "block" }}>
              {erros.anoFab}
            </span>
          )}
        </div>
        <div className="field-group">
          <label>
            Combustível<span className="req">*</span>
          </label>
          <select
            className="input"
            aria-label="Combustível"
            value={f.dadosEscolhidos.combustivel ? f.combustivel : ""}
            onChange={(e) => {
              if (e.target.value) up("combustivel", e.target.value);
              up("dadosEscolhidos", { ...f.dadosEscolhidos, combustivel: e.target.value !== "" });
            }}
          >
            <option value="">Selecione</option>
            <option>Flex</option>
            <option>Gasolina</option>
            <option>Álcool</option>
            <option>Diesel</option>
            <option>Elétrico</option>
          </select>
        </div>
        <div className="field-group">
          <label>Tipo de Câmbio</label>
          <select
            className="input"
            aria-label="Tipo de Câmbio"
            value={f.tipoCambio}
            onChange={(e) => up("tipoCambio", e.target.value)}
          >
            <option value="">Deixar o portal inferir (recomendado)</option>
            <option value="Manual">Manual</option>
            <option value="Automático">Automático</option>
            <option value="Semiautomático">Semiautomático</option>
          </select>
          {erros.tipoCambio && (
            <span className="hint" style={{ color: "var(--alert)", display: "block" }}>
              {erros.tipoCambio}
            </span>
          )}
        </div>
        <div className="field-group">
          <label>Valor FIPE</label>
          <input
            className="input"
            value={fipeValor}
            maxLength={100}
            onChange={(e) => setFipeValor(e.target.value)}
            placeholder="Preenche via FIPE ou digite (ex.: R$ 45.000,00)"
          />
        </div>
        <div className="field-group">
          <label>Alienado</label>
          <div className="row" style={{ gap: 14, paddingTop: 6 }}>
            <label>
              <input
                type="checkbox"
                checked={f.alienado}
                onChange={(e) => up("alienado", e.target.checked)}
              />{" "}
              Sim
            </label>
          </div>
        </div>
        {f.alienado && (
          <div className="field-group">
            <label>Banco / Financeira</label>
            <input
              className="input"
              value={f.banco}
              maxLength={150}
              onChange={(e) => up("banco", e.target.value)}
            />
            {erros.banco && (
              <span className="hint" style={{ color: "var(--alert)", display: "block" }}>
                {erros.banco}
              </span>
            )}
          </div>
        )}
        <div className="field-group">
          <label>
            KM mensal<span className="req">*</span>
          </label>
          <input
            className="input"
            value={f.kmMensal}
            inputMode="numeric"
            onChange={(e) => up("kmMensal", maskKm(e.target.value))}
            placeholder="1.000 km"
          />
        </div>
      </div>

      <UsoVeiculoFields f={f} up={up} />
      <DadosComplementaresFold f={f} up={up} />
      <AcessoriosFold f={f} up={up} />
    </>
  );
}
