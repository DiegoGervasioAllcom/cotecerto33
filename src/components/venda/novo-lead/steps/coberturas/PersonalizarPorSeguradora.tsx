// Bloco "Personalizar por seguradora" do passo Coberturas (V12.3.7) — espelha
// `segPersonalizacao()` do protótipo V12, sem as marcas de foco nem a linha
// "(todas)". Uma linha por seguradora do Passo 2; o ajuste é gravado ao
// alterar (debounce curto) e só vale ao recalcular aquela seguradora.
import { comissaoEditavel, nomeCanonicoSeguradora } from "@/lib/seguradora-canonica";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTutorialPreview } from "@/components/tutorial/tutorial-preview-context";
import { SeguradoraBadge } from "@/components/venda/novo-lead/SeguradoraBadge";
import {
  ajusteSeguradoraSchema,
  COMISSAO_SEM_APROVACAO_MIN,
} from "@/components/venda/novo-lead/ajusteSeguradora.schema";
import {
  useAjustesSeguradora,
  useSalvarAjusteSeguradora,
  type AjusteGuardado,
} from "@/components/venda/novo-lead/hooks/useAjustesSeguradora";
import { AbasPersonalizacao, type AbaPersonalizacao } from "./AbasPersonalizacao";
import { CampoComissao } from "./CampoComissao";
import {
  CAMPOS_AJUSTE,
  comissaoInicial,
  entradaDoAjuste,
  validoOuVazio,
  type Campo,
  type CoberturaGlobal,
} from "./camposAjuste";

const DEBOUNCE_MS = 500;

type Props = {
  cotacaoId: string | null;
  seguradoras: string[];
  global: CoberturaGlobal;
};

type Status = { tipo: "ok" } | { tipo: "erro"; msg: string } | { tipo: "salvando" } | null;

function Linha({
  seguradora,
  cotacaoId,
  global,
  guardado,
  desabilitado,
  aba,
  onErro,
}: {
  seguradora: string;
  cotacaoId: string | null;
  global: CoberturaGlobal;
  guardado?: AjusteGuardado;
  desabilitado: boolean;
  aba: AbaPersonalizacao;
  /** Erro atual da linha (`null` = sem erro), para o bloco avisar recolhido. */
  onErro: (seguradora: string, msg: string | null) => void;
}) {
  const salvar = useSalvarAjusteSeguradora(cotacaoId);
  const [edicoes, setEdicoes] = useState<Partial<Record<Campo, string>>>({});
  const [comissaoEd, setComissaoEd] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Sempre a versão mais recente, para o timer não gravar valores velhos.
  const ultimo = useRef<{
    valores: Record<Campo, string>;
    comissao: string;
    guardado?: AjusteGuardado;
  }>(null);

  const valores = Object.fromEntries(
    CAMPOS_AJUSTE.map((c) => [
      c.k,
      validoOuVazio(edicoes[c.k] ?? guardado?.[c.k] ?? global[c.k], c.opcoes),
    ]),
  ) as Record<Campo, string>;
  const comissao = comissaoEd ?? comissaoInicial(guardado);
  ultimo.current = { valores, comissao, guardado };

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const erro = status?.tipo === "erro" ? status.msg : null;
  useEffect(() => onErro(seguradora, erro), [onErro, seguradora, erro]);

  async function gravar() {
    const atual = ultimo.current;
    if (!atual) return;
    const r = ajusteSeguradoraSchema.safeParse(
      entradaDoAjuste(
        atual.valores,
        global,
        atual.guardado,
        comissaoEditavel(seguradora) ? atual.comissao : "",
      ),
    );
    // Nada difere do Passo 5 e nada foi guardado: não há o que gravar.
    if (!r.success) {
      const msgComissao = r.error.issues.find((i) => i.path[0] === "comissao")?.message;
      setStatus(msgComissao ? { tipo: "erro", msg: msgComissao } : null);
      return;
    }
    if (r.data.comissao != null && r.data.comissao < COMISSAO_SEM_APROVACAO_MIN) {
      setStatus({
        tipo: "erro",
        msg: "Abaixo de 20% exige aprovação: solicite pela engrenagem da seguradora depois de calcular.",
      });
      return;
    }
    setStatus({ tipo: "salvando" });
    const res = await salvar(seguradora, r.data);
    setStatus(res.ok ? { tipo: "ok" } : { tipo: "erro", msg: res.erro });
  }

  function agendar() {
    setStatus(null);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void gravar(), DEBOUNCE_MS);
  }

  function alterar(k: Campo, v: string) {
    setEdicoes((prev) => ({ ...prev, [k]: v }));
    // O timer lê `ultimo` ao disparar, já com a edição aplicada.
    ultimo.current = { valores: { ...valores, [k]: v }, comissao, guardado };
    agendar();
  }

  function alterarComissao(v: string) {
    setComissaoEd(v);
    ultimo.current = { valores, comissao: v, guardado };
    agendar();
  }

  return (
    <div className="seg-row" data-testid={`seg-row-${seguradora}`}>
      <SeguradoraBadge nome={seguradora} tam="sm" />
      <div className="seg-row-fields">
        {aba === "com" && (
          <CampoComissao
            editavel={comissaoEditavel(seguradora)}
            id={`perso-${seguradora}-comissao`}
            value={comissao}
            disabled={desabilitado}
            onChange={alterarComissao}
          />
        )}
        {aba === "cob" &&
          CAMPOS_AJUSTE.map((c) => (
            <div className="field-group" key={c.k}>
              <label htmlFor={`perso-${seguradora}-${c.k}`}>{c.label}</label>
              <select
                id={`perso-${seguradora}-${c.k}`}
                className="input"
                value={valores[c.k]}
                disabled={desabilitado}
                onChange={(e) => alterar(c.k, e.target.value)}
              >
                {valores[c.k] === "" && <option value="">—</option>}
                {c.opcoes.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>
          ))}
        {status?.tipo === "ok" && (
          <div className="muted small" role="status" data-testid={`seg-status-${seguradora}`}>
            guardado
          </div>
        )}
        {status?.tipo === "erro" && (
          <div className="muted small" role="alert" style={{ color: "var(--alert)" }}>
            {status.msg}
          </div>
        )}
      </div>
    </div>
  );
}

export function PersonalizarPorSeguradora({ cotacaoId, seguradoras, global }: Props) {
  // Começa recolhido: clicar numa aba abre; clicar na aba aberta fecha.
  const [aba, setAba] = useState<AbaPersonalizacao | null>(null);
  const [erros, setErros] = useState<Record<string, string | null>>({});
  const registrarErro = useCallback(
    (seguradora: string, msg: string | null) =>
      setErros((atual) =>
        (atual[seguradora] ?? null) === msg ? atual : { ...atual, [seguradora]: msg },
      ),
    [],
  );
  const tutorial = useTutorialPreview();
  // O tutorial explica os campos, então lá o bloco fica sempre aberto.
  const abaAberta = aba ?? (tutorial ? "cob" : null);
  const ajustes = useAjustesSeguradora(tutorial ? null : cotacaoId);
  // Sem cotação (ou no preview do tutorial) o bloco é só ilustrativo: nunca chama o RPC.
  const desabilitado = !cotacaoId || !!tutorial;
  const lista = tutorial ? seguradoras.slice(0, 2) : seguradoras;

  return (
    <>
      <div
        className="acc-sec-t"
        style={{ marginTop: 18, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}
      >
        Personalizar por seguradora
        <span className="lbl-soft">cada seguradora tem planos e regras próprias</span>
      </div>
      <div className="seg-perso">
        <AbasPersonalizacao
          ativa={abaAberta}
          onChange={(nova) => setAba((atual) => (atual === nova ? null : nova))}
        />
        {/* Recolhido, o erro da linha não aparece: avisa aqui. */}
        {abaAberta === null &&
          lista.map(
            (s) =>
              erros[s] && (
                <div
                  key={s}
                  className="muted small"
                  role="alert"
                  style={{ marginTop: 10, color: "var(--alert)" }}
                >
                  <strong>{s}:</strong> {erros[s]}
                </div>
              ),
          )}
        {/* Recolhido via `hidden` (não desmonta): o debounce de uma edição
            pendente segue e grava mesmo se o usuário fechar logo depois. */}
        <div style={{ marginTop: 12 }} hidden={abaAberta === null}>
          {lista.length === 0 && (
            <div className="muted small">Selecione seguradoras no passo Seguro.</div>
          )}
          {lista.map((s) => (
            <Linha
              key={s}
              seguradora={s}
              cotacaoId={cotacaoId}
              global={global}
              guardado={ajustes[nomeCanonicoSeguradora(s)]}
              desabilitado={desabilitado}
              aba={abaAberta ?? "cob"}
              onErro={registrarErro}
            />
          ))}
        </div>
        <div className="muted small" style={{ marginTop: 10 }} hidden={abaAberta === null}>
          <svg width="13" height="13">
            <use href="#i-info" />
          </svg>{" "}
          O ajuste vale só ao recalcular uma seguradora; o cálculo geral usa as coberturas acima.
        </div>
      </div>
    </>
  );
}
