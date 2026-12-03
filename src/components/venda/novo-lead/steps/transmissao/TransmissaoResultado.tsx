import { Link } from "@tanstack/react-router";
import type { Form } from "@/components/venda/novo-lead/types";
import { SeguradoraBadge } from "@/components/venda/novo-lead/SeguradoraBadge";
import { useTransmissaoProgresso } from "@/hooks/useTransmissaoProgresso";
import { MOTIVO_SIMULACAO } from "@/lib/transmissao-simulacao";
import { TransmissaoEspera } from "./TransmissaoEspera";
import { TransmissaoTransmitidaCard } from "./TransmissaoTransmitidaCard";

export type ResultadoTransmissaoEstado = {
  status: "enviada" | "transmitida" | "falha";
  motivo: string | null;
  mensagem: string | null;
  propostaId: string | null;
};

type Props = {
  seguradora: string;
  resultado: ResultadoTransmissaoEstado | null;
  tentarNovamente: () => void;
  f: Form;
  veiculoNome?: string;
  /** Tentativa em aberto: alimenta os passos reais do robô. */
  tentativaId?: string | null;
};

// Onda 3 (T.10): o resultado real (transmitido / recusado pelo portal) só
// chega depois, pelo webhook do robô — esta tela só reflete o polling de
// `cotacao_transmissoes` (mesmo padrão de `useSimulacaoCalculo`). Movida de
// `StepCalculo.tsx` quase sem mudança visual.
//
// Frente 3 (V12.1.13 parcial): o ramo `transmitida` ganhou o card completo
// de `transmResultado()` do protótipo (`TransmissaoTransmitidaCard`), com os
// dados persistidos da proposta. Os ramos `aguardando`/`falha` continuam
// como estavam — nada de simular status aqui (V12.1.28).
export function TransmissaoResultado({
  seguradora,
  resultado,
  tentarNovamente,
  f,
  veiculoNome,
  tentativaId,
}: Props) {
  const progresso = useTransmissaoProgresso(resultado ? null : tentativaId);
  if (resultado?.status === "transmitida" && resultado.propostaId) {
    return (
      <TransmissaoTransmitidaCard
        propostaId={resultado.propostaId}
        f={f}
        veiculoNome={veiculoNome}
      />
    );
  }

  return (
    <div className="card" style={{ padding: 20, marginBottom: 12, textAlign: "center" }}>
      <div className="calc-ins" style={{ justifyContent: "center", marginBottom: 12 }}>
        <SeguradoraBadge nome={seguradora} tam="sm" /> {seguradora}
      </div>

      {!resultado && <TransmissaoEspera v={progresso} />}

      {resultado?.status === "transmitida" && !resultado.propostaId && (
        <>
          <svg width="28" height="28" style={{ color: "var(--ok, #16a34a)" }}>
            <use href="#i-check" />
          </svg>
          <div style={{ marginTop: 8, fontWeight: 600 }}>Proposta transmitida com sucesso</div>
          <Link to="/venda/emissao" className="btn btn-yellow" style={{ marginTop: 12 }}>
            Ir para Emissão
          </Link>
        </>
      )}

      {resultado?.status === "falha" && (
        <>
          {/* Simulação (ambiente de teste): o robô preencheu o formulário e parou
              antes do Efetivar. Não é erro nem venda — destaque neutro. */}
          {resultado.motivo === MOTIVO_SIMULACAO && (
            <div style={{ marginTop: 8, fontWeight: 600 }}>
              Simulação concluída — nada foi transmitido
            </div>
          )}
          <div
            style={{
              marginTop: 8,
              padding: "10px 14px",
              borderRadius: 8,
              background:
                resultado.motivo === MOTIVO_SIMULACAO ? "var(--soft-bg)" : "var(--alert-soft)",
              color: resultado.motivo === MOTIVO_SIMULACAO ? "inherit" : "var(--alert)",
              fontSize: 13,
              textAlign: "left",
            }}
          >
            {resultado.motivo && (
              <span className="chip chip-slate" style={{ marginRight: 8 }}>
                {resultado.motivo}
              </span>
            )}
            {resultado.mensagem || "A seguradora recusou a transmissão desta proposta."}
          </div>
          <div className="row" style={{ justifyContent: "center", gap: 8, marginTop: 12 }}>
            {/* RECUSADA_PELO_PORTAL é rejeição de regra de negócio do portal (ex.:
                duplicidade) — reenviar os mesmos dados não muda o resultado, então
                "Tentar novamente" não faz sentido aqui. A proposta já foi registrada
                como negociação recusada (com o motivo no histórico de versão) — ela
                nunca chegou a transmitir com sucesso, então continua em Em
                negociação (não em Emissão, que só lista propostas transmitidas). */}
            {resultado.motivo === "RECUSADA_PELO_PORTAL" ? (
              resultado.propostaId && (
                <Link
                  to="/venda/em-negociacao"
                  search={{ selected: resultado.propostaId }}
                  className="btn btn-slate"
                >
                  Ver proposta
                </Link>
              )
            ) : (
              <>
                <button className="btn btn-ghost" onClick={tentarNovamente}>
                  Tentar novamente
                </button>
                {resultado.propostaId && (
                  <Link
                    to="/venda/em-finalizacao"
                    search={{ selected: resultado.propostaId }}
                    className="btn btn-slate"
                  >
                    Ver proposta
                  </Link>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
