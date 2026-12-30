// Lista comparativa do passo Cálculo (`.calc-lista`/`.calc-table` no
// protótipo V12 · `calcLista()`, cotecerto_prototipo_v12 linha ~4685) —
// seguradoras em coluna, coberturas em linha, como os "cartões resumidos"
// do Quiver. Virou a visão padrão do passo (V12.3.5); a alternância com o
// grid de cartões fica na `CalculoToolbar`.
//
// Sem o filtro Compreensiva/Demais/Todas nem o rótulo de tipo de cobertura
// sob cada seguradora — decisão do usuário (V12.3.12): não há dado real de
// tipo de cobertura por oferta hoje. A linha "Ações" fica reservada e vazia
// pra V12.3.6 preencher.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Form } from "@/components/venda/novo-lead/types";
import { type ResultadoCalculo } from "@/components/venda/novo-lead/hooks/useSimulacaoCalculo";
import { MotivoSemRetorno } from "./MotivoSemRetorno";
import { marcaExibicaoCard } from "@/lib/seguradora-marcas";
import { SeguradoraTile } from "@/components/venda/novo-lead/SeguradoraBadge";
import type { DescontoInfo } from "@/components/venda/cotacoes/useDescontoAdicional";
import {
  coberturaEntries,
  coberturaLabelsUnion,
  ehLinhaModalidade,
  modalidadeComValor,
  ordenarCoberturaLabels,
  gruposOpcoesResultado,
  semRetornoPorFaixa,
  seguradorasSemRetorno,
  tituloResultado,
  type SemRetornoItem,
  type SeguradoraSemRetorno,
} from "@/components/venda/cotacoes/quiver-resultado";
import {
  colunasPorOferta,
  montarGradeParcelamento,
} from "@/components/venda/cotacoes/ComparativoParcelamento";
import { CalculoParcelamento } from "./CalculoParcelamento";
import { SegAcoes } from "./SegAcoes";
import { filtrarSemRetornoPorSeguradora } from "./filtro-seguradora";
import { SeloPersonalizada } from "./SeloPersonalizada";
import type { CoberturaGlobal } from "./PersonalizarSeguradoraModal";
import type { EscolhaCard } from "./types";

type Props = {
  f: Form;
  resultados: ResultadoCalculo[];
  // Lista completa (sem o filtro de faixa de preço) só para decidir quem é
  // "sem retorno" de verdade — uma oferta escondida pela faixa não pode virar
  // "sem retorno" (ela voltou, só está fora da faixa escolhida).
  todosResultados: ResultadoCalculo[];
  /** Seguradoras escolhidas no filtro da barra (vazio = todas). */
  seguradorasFiltro: readonly string[];
  // Contrato opcional do robô (V12.4.2): motivo real de quem não voltou preço.
  semRetorno: SemRetornoItem[];
  cotacaoId: string | null;
  erroGlobal: string | null;
  escolhaDoCard: (r: ResultadoCalculo) => EscolhaCard;
  setEscolha: (cardId: string, escolha: EscolhaCard) => void;
  onEscolherOferta: (r: ResultadoCalculo) => void;
  onContratarParcela: (r: ResultadoCalculo, grupoId: string, opcaoId: string) => void;
  // Ações por seguradora (`.seg-acoes` · V12.3.6) — infoFor/onAbrirDesconto
  // vêm do `useDescontoAdicional` chamado em `StepCalculo`.
  infoDescontoFor: (r: ResultadoCalculo) => DescontoInfo;
  onAbrirDesconto: (r: ResultadoCalculo) => void;
  onRecalcularSeguradora: (r: ResultadoCalculo) => Promise<void>;
  coberturaGlobal: CoberturaGlobal;
  onImprimirProposta: (r: ResultadoCalculo) => void;
  /** Valor FIPE do veículo (R$) para completar a Modalidade com o valor em reais. */
  fipeValor?: number | null;
};

type ColunaOferta = { tipo: "oferta"; resultado: ResultadoCalculo };
type ColunaSemRetorno = { tipo: "sem-retorno" } & SeguradoraSemRetorno;
type Coluna = ColunaOferta | ColunaSemRetorno;

type Nav = { n: number; esq: number; dir: number; colW: number };
const NAV_VAZIO: Nav = { n: 0, esq: 0, dir: 0, colW: 0 };

// Altura máxima da caixa da tabela: cabe na janela (o cabeçalho com os logos fica fixo ao rolar).
const ALTURA_MAX_TABELA = "calc(100dvh - 160px)";

export function CalculoLista({
  f,
  resultados,
  todosResultados,
  seguradorasFiltro,
  semRetorno,
  cotacaoId,
  erroGlobal,
  escolhaDoCard,
  setEscolha,
  onEscolherOferta,
  onContratarParcela,
  infoDescontoFor,
  onAbrirDesconto,
  onRecalcularSeguradora,
  coberturaGlobal,
  onImprimirProposta,
  fipeValor,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [nav, setNav] = useState<Nav>(NAV_VAZIO);

  // Seguradoras selecionadas pelo vendedor no passo Seguro que não têm
  // nenhum card no retorno da Quiver — real (comparação com `todosResultados`,
  // a lista cheia, não a já filtrada por faixa de preço), nunca uma lista
  // fixa inventada como no protótipo (`SEG_SEM_RETORNO`).
  const semRetornoInteiro = useMemo(
    () =>
      filtrarSemRetornoPorSeguradora(
        seguradorasSemRetorno(semRetorno, todosResultados, f.seguradorasSel ?? []),
        seguradorasFiltro,
      ),
    [semRetorno, f.seguradorasSel, todosResultados, seguradorasFiltro],
  );

  const colunas: Coluna[] = useMemo(
    () => [
      ...resultados.map((resultado): Coluna => ({ tipo: "oferta", resultado })),
      ...semRetornoInteiro.map((item): Coluna => ({ tipo: "sem-retorno", ...item })),
    ],
    [resultados, semRetornoInteiro],
  );

  const coberturaLabels = useMemo(
    () => ordenarCoberturaLabels(coberturaLabelsUnion(resultados)),
    [resultados],
  );
  // Franquias lado a lado (até 2 faixas): cada oferta ocupa `nFaixas` subcolunas.
  const grade = montarGradeParcelamento(resultados, escolhaDoCard);
  const nFaixas = colunasPorOferta(grade);

  const atualizarNav = useCallback(() => {
    const el = containerRef.current;
    const n = colunas.length;
    if (!el || !n) {
      setNav(NAV_VAZIO);
      return;
    }
    const lbl = el.querySelector<HTMLElement>(".cl-lbl");
    const lblW = lbl?.offsetWidth ?? 180;
    const colW = (el.scrollWidth - lblW) / n;
    if (!colW || colW < 1) {
      setNav({ n, esq: 0, dir: 0, colW: 0 });
      return;
    }
    const fora = el.scrollWidth - el.clientWidth;
    let esq = Math.round(el.scrollLeft / colW);
    const visiveis = Math.max(1, Math.floor((el.clientWidth - lblW) / colW));
    let dir = Math.max(0, n - esq - visiveis);
    if (fora <= 2) {
      esq = 0;
      dir = 0;
    }
    setNav({ n, esq, dir, colW });
  }, [colunas.length]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    atualizarNav();
    const observer = new ResizeObserver(atualizarNav);
    observer.observe(el);
    const table = el.querySelector("table");
    if (table) observer.observe(table);
    return () => observer.disconnect();
  }, [colunas, atualizarNav]);

  function rolar(direcao: -1 | 1) {
    containerRef.current?.scrollBy({ left: direcao * nav.colW, behavior: "smooth" });
    setTimeout(atualizarNav, 300);
  }

  // Escolha e grupo de pagamento atuais de cada oferta.
  const gruposSelecionados = useMemo(
    () =>
      resultados.map((resultado) => {
        const escolha = escolhaDoCard(resultado);
        const grupo = gruposOpcoesResultado(resultado).find((item) => item.id === escolha.grupoId);
        return { resultado, escolha, grupo };
      }),
    [resultados, escolhaDoCard],
  );

  // Faixas sem retorno dentro de cards que voltaram (rótulo real do robô).
  const faixasSemRetorno = useMemo(
    () => [
      ...new Set(resultados.flatMap((r) => semRetornoPorFaixa(semRetorno, r).map((i) => i.faixa))),
    ],
    [resultados, semRetorno],
  );

  if (colunas.length === 0) {
    // Tudo escondido pelos filtros: o aviso com "Limpar filtros" fica no `StepCalculo`.
    if (todosResultados.length > 0) return null;
    return (
      <div className="calc-lista" data-tour="calc-lista">
        <div className="muted small" style={{ padding: 24, textAlign: "center" }}>
          Nenhuma seguradora selecionada para esta cotação.
        </div>
      </div>
    );
  }

  const temContador = nav.n > 0 && (nav.esq > 0 || nav.dir > 0);

  return (
    <>
      <div className="cl-nav" data-tour="cl-nav">
        <button
          type="button"
          className="cl-arrow"
          title="Ver as seguradoras à esquerda"
          disabled={nav.esq <= 0}
          onClick={() => rolar(-1)}
        >
          <svg width="16" height="16">
            <use href="#i-chevron-left" />
          </svg>
        </button>
        <span className="cl-cont">
          {nav.n === 0 ? (
            "Role para ver todas as seguradoras"
          ) : temContador ? (
            <>
              {nav.esq > 0 && (
                <>
                  <strong>{nav.esq}</strong> à esquerda
                </>
              )}
              {nav.esq > 0 && nav.dir > 0 && " · "}
              {nav.dir > 0 && (
                <>
                  <strong>{nav.dir}</strong> à direita
                </>
              )}{" "}
              <span className="cl-de">de {nav.n} seguradoras</span>
            </>
          ) : (
            <>
              todas as <strong>{nav.n}</strong> seguradoras estão na tela
            </>
          )}
        </span>
        <button
          type="button"
          className="cl-arrow"
          title="Ver as seguradoras à direita"
          disabled={nav.dir <= 0}
          onClick={() => rolar(1)}
        >
          <svg width="16" height="16">
            <use href="#i-chevron-right" />
          </svg>
        </button>
      </div>

      <div
        className="calc-lista"
        ref={containerRef}
        onScroll={atualizarNav}
        data-tour="calc-lista"
        role="region"
        aria-label="Lista de cálculo com rolagem"
        tabIndex={0}
        // Como na Quiver: a tabela rola por dentro e o cabeçalho (logos) fica fixo no topo da caixa.
        style={{ maxHeight: ALTURA_MAX_TABELA, overflowY: "auto" }}
      >
        <table className="calc-table">
          <thead>
            <tr>
              <th className="cl-lbl">Coberturas</th>
              {colunas.map((coluna) => {
                const chave = coluna.tipo === "oferta" ? coluna.resultado.cardId : coluna.chave;
                const nome =
                  coluna.tipo === "oferta"
                    ? marcaExibicaoCard(coluna.resultado)
                    : coluna.seguradora;
                return (
                  <th key={chave} colSpan={nFaixas} style={{ zIndex: 2 }}>
                    <div className="cl-seg">
                      <SeguradoraTile nome={nome} tam="t-sm" on={coluna.tipo === "oferta"} />
                      <small>
                        {coluna.tipo === "oferta"
                          ? tituloResultado(coluna.resultado)
                          : "sem retorno"}
                      </small>
                      {coluna.tipo === "oferta" && coluna.resultado.secao && (
                        <small>{coluna.resultado.secao}</small>
                      )}
                      {coluna.tipo === "oferta" && (
                        <SeloPersonalizada
                          cotacaoId={cotacaoId}
                          seguradora={coluna.resultado.seguradora}
                        />
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {coberturaLabels.map((label, linhaIndex) => (
              // Zebra: linhas alternadas com fundo suave, como na Quiver.
              <tr
                key={label}
                style={linhaIndex % 2 === 1 ? { background: "var(--offwhite)" } : undefined}
              >
                <td className="cl-lbl">{label}</td>
                {colunas.map((coluna) => {
                  const chave = coluna.tipo === "oferta" ? coluna.resultado.cardId : coluna.chave;
                  const valor =
                    coluna.tipo === "oferta"
                      ? coberturaEntries(coluna.resultado).find(
                          ([candidato]) => candidato === label,
                        )?.[1]
                      : undefined;
                  return (
                    <td key={chave} colSpan={nFaixas}>
                      {valor === undefined ? (
                        <span className="nc">
                          {coluna.tipo === "oferta" ? "Indisponível" : "—"}
                        </span>
                      ) : ehLinhaModalidade(label) ? (
                        modalidadeComValor(valor, fipeValor)
                      ) : (
                        valor
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr>
              <td className="cl-lbl">Forma de pagamento</td>
              {colunas.map((coluna) => {
                if (coluna.tipo === "sem-retorno")
                  return (
                    <td key={coluna.chave} colSpan={nFaixas}>
                      <span className="nc">—</span>
                    </td>
                  );
                const { resultado } = coluna;
                const gruposPagamento = gruposOpcoesResultado(resultado);
                const escolha = escolhaDoCard(resultado);
                return (
                  <td key={resultado.cardId} colSpan={nFaixas}>
                    <select
                      className="select-mini"
                      style={{ width: "100%" }}
                      aria-label="Forma de pagamento"
                      value={escolha.grupoId}
                      disabled={gruposPagamento.length === 0}
                      onChange={(e) => {
                        const grupo = gruposPagamento.find((item) => item.id === e.target.value);
                        setEscolha(resultado.cardId, {
                          grupoId: e.target.value,
                          opcaoId: grupo?.opcoes[0]?.id ?? "",
                        });
                      }}
                    >
                      {gruposPagamento.length === 0 && <option value="">Indisponível</option>}
                      {gruposPagamento.map((grupo) => (
                        <option key={grupo.id} value={grupo.id}>
                          {grupo.formaPagamento}
                        </option>
                      ))}
                    </select>
                  </td>
                );
              })}
            </tr>
            <CalculoParcelamento
              colunas={colunas}
              grade={grade}
              nFaixas={nFaixas}
              setEscolha={setEscolha}
              onContratarParcela={onContratarParcela}
            />
            {faixasSemRetorno.map((faixa) => (
              <tr className="cl-parc" key={`sem-faixa-${faixa}`}>
                <td className="cl-lbl">Sem retorno · {faixa}</td>
                {colunas.map((coluna) => {
                  if (coluna.tipo === "sem-retorno")
                    return (
                      <td key={coluna.chave} colSpan={nFaixas}>
                        <span className="nc">—</span>
                      </td>
                    );
                  const motivo = semRetornoPorFaixa(semRetorno, coluna.resultado).find(
                    (item) => item.faixa === faixa,
                  )?.motivo;
                  return (
                    <td key={coluna.resultado.cardId} colSpan={nFaixas}>
                      {motivo ? (
                        <MotivoSemRetorno
                          motivo={motivo}
                          seguradora={coluna.resultado.seguradora}
                        />
                      ) : (
                        <span className="nc">—</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr>
              <td className="cl-lbl">Ações</td>
              {colunas.map((coluna) => {
                if (coluna.tipo === "sem-retorno")
                  return <td key={coluna.chave} colSpan={nFaixas} />;
                const { resultado } = coluna;
                // Lista cheia: o recálculo descarta também as ofertas escondidas pelos filtros.
                const outrasSeguradoras = todosResultados
                  .filter((outro) => outro.cardId !== resultado.cardId)
                  .map((outro) => outro.seguradora);
                return (
                  <td key={resultado.cardId} colSpan={nFaixas}>
                    <SegAcoes
                      resultado={resultado}
                      cotacaoId={cotacaoId}
                      info={infoDescontoFor(resultado)}
                      onAbrirDesconto={() => onAbrirDesconto(resultado)}
                      outrasSeguradoras={outrasSeguradoras}
                      onRecalcular={() => onRecalcularSeguradora(resultado)}
                      coberturaGlobal={coberturaGlobal}
                      onImprimir={() => onImprimirProposta(resultado)}
                    />
                  </td>
                );
              })}
            </tr>
            <tr>
              <td className="cl-lbl" />
              {colunas.map((coluna) => {
                if (coluna.tipo === "sem-retorno")
                  return (
                    <td key={coluna.chave} colSpan={nFaixas}>
                      <span className="nc">Sem retorno</span>
                      {coluna.motivo || erroGlobal ? (
                        <div>
                          <MotivoSemRetorno
                            motivo={coluna.motivo || erroGlobal || ""}
                            seguradora={coluna.seguradora}
                          />
                        </div>
                      ) : null}
                    </td>
                  );
                const { resultado } = coluna;
                const item = gruposSelecionados.find(
                  (g) => g.resultado.cardId === resultado.cardId,
                );
                const escolha = item?.escolha;
                const opcaoSelecionada = item?.grupo?.opcoes.find((o) => o.id === escolha?.opcaoId);
                return (
                  <td key={resultado.cardId} colSpan={nFaixas}>
                    <button
                      className="btn btn-yellow btn-sm"
                      type="button"
                      disabled={!cotacaoId || !opcaoSelecionada}
                      title={
                        cotacaoId
                          ? `Gerar proposta (${marcaExibicaoCard(resultado)})`
                          : "Salve a cotação antes de gerar a proposta"
                      }
                      onClick={() => onEscolherOferta(resultado)}
                    >
                      <svg width="12" height="12">
                        <use href="#i-check" />
                      </svg>{" "}
                      Contratar
                    </button>
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}
