import { useMemo, useState, type CSSProperties } from "react";
import type { Form } from "@/components/venda/novo-lead/types";
import type { ResultadoCalculo } from "@/components/venda/novo-lead/hooks/useSimulacaoCalculo";
import { marcaExibicaoCard } from "@/lib/seguradora-marcas";
import { SeguradoraBadge } from "@/components/venda/novo-lead/SeguradoraBadge";
import { nomeCanonicoSeguradora } from "@/lib/seguradora-canonica";
import { ehSeguradoraPorto } from "@/lib/transmissao-porto";
import { ehParcelado, ehSeguradoraAllianz } from "@/lib/transmissao-allianz";
import {
  AVISO_FORMA_NAO_SUPORTADA_BRADESCO,
  ehFormaNaoSuportadaBradesco,
  ehSeguradoraBradesco,
} from "@/lib/transmissao-bradesco";
import { useAuth } from "@/lib/auth";
import {
  cpfVendedorDigitos,
  ehFamiliaYelum,
  ehSeguradoraYelum,
  tipoLogradouroYelumDoEndereco,
} from "@/lib/transmissao-yelum";
import { ehSeguradoraHdi, ERRO_PRODUTO_SEM_ID_HDI, ufPlacaDoEndereco } from "@/lib/transmissao-hdi";
import { ehSeguradoraMapfre, exigeDiaVencimentoMapfre } from "@/lib/transmissao-mapfre";
import { mascararData } from "@/lib/transmissao-pagador";
import { baseDoForm } from "@/lib/transmissao-rascunho";
import {
  dadosComplementaresTransmissaoPortoSchema,
  validarDadosComplementaresAllianz,
  validarDadosComplementaresBradesco,
  validarDadosComplementaresHdi,
  validarDadosComplementaresMapfre,
  validarDadosComplementaresTokio,
  validarDadosComplementaresYelum,
  dadosComplementaresTransmissaoSchema,
  type DadosComplementaresTransmissao,
} from "../TransmissaoDadosComplementares.schema";
import { tipoLogradouroDoEndereco, vencimentoPadraoTokio } from "@/lib/transmissao-tokio";
import { TransmissaoDadosAllianz, type CamposAllianz } from "./TransmissaoDadosAllianz";
import { TransmissaoDadosBradesco, type CamposBradesco } from "./TransmissaoDadosBradesco";
import { TransmissaoDadosHdi, type CamposHdi } from "./TransmissaoDadosHdi";
import { TransmissaoDadosMapfre, type CamposMapfre } from "./TransmissaoDadosMapfre";
import { TransmissaoDadosPorto, type CamposPorto } from "./TransmissaoDadosPorto";
import { TransmissaoDadosYelum, type CamposYelum } from "./TransmissaoDadosYelum";
import { TransmissaoDadosTokio, type CamposTokio } from "./TransmissaoDadosTokio";

export type { DadosComplementaresTransmissao } from "../TransmissaoDadosComplementares.schema";

type Props = {
  f: Form;
  /** Marca/modelo/ano por nome (o `Form` só tem códigos). */
  veiculoNome?: string;
  resultado: ResultadoCalculo;
  formaPagamento: string;
  parcelas: string;
  /**
   * Valores já digitados neste passo (voltar do passo seguinte ou "tentar
   * novamente" após uma falha): o vendedor não precisa redigitar. Só em
   * memória — nada disso é persistido.
   */
  inicial?: DadosComplementaresTransmissao | null;
  /** Recebe o que já foi digitado, para o pai guardar em memória (ex.: ao trocar de forma de pagamento). */
  onVoltar: (dados: DadosComplementaresTransmissao) => void;
  onConfirmar: (dados: DadosComplementaresTransmissao) => void;
};

type ErrosEndereco = Partial<
  Record<keyof DadosComplementaresTransmissao["enderecoCorrespondencia"], string>
>;
type Erros = Partial<
  Record<keyof Omit<DadosComplementaresTransmissao, "enderecoCorrespondencia">, string>
> & {
  enderecoCorrespondencia?: ErrosEndereco;
};

export function TransmissaoDadosComplementares({
  f,
  veiculoNome,
  resultado,
  formaPagamento,
  parcelas,
  inicial,
  onVoltar,
  onConfirmar,
}: Props) {
  // Grupo Porto (Porto e Azul): renda, ramo de atividade e PEP são exigidos pela Efetivação.
  const ehPorto = ehSeguradoraPorto(resultado.seguradora);
  // Tokio: Efetivação própria — sem RG, renavam, cor nem "dia de vencimento das demais parcelas".
  const ehTokio = nomeCanonicoSeguradora(resultado.seguradora) === "tokio";
  // Allianz: Efetivação própria — sem RG, renavam, cor nem PEP; renda, ramo e "veículo alienado" próprios.
  const ehAllianz = ehSeguradoraAllianz(resultado.seguradora);
  // Mapfre: Efetivação própria — documento/emissão/órgão/ramo/renda e número do documento do vendedor; sem renavam nem cor.
  const ehMapfre = ehSeguradoraMapfre(resultado.seguradora);
  // Bradesco: ramo, renda e tipo de logradouro do vendedor; documento/órgão vêm do portal; sem renavam nem cor.
  const ehBradesco = ehSeguradoraBradesco(resultado.seguradora);
  // "Cartão Bradesco Seguros" não foi mapeado: não dá para transmitir.
  const formaBloqueada = ehFormaNaoSuportadaBradesco(resultado.seguradora, formaPagamento);
  // Yelum: ramo, renda, tipo de logradouro e CPF do vendedor; sem documento, órgão nem renavam.
  const ehYelum = ehFamiliaYelum(resultado.seguradora);
  const exigeCpfVendedor = ehSeguradoraYelum(resultado.seguradora);
  // HDI: ocupação, faixa salarial, PEP (Sim/Não) e UF da placa; sem documento, renavam, logradouro nem CPF do vendedor.
  const ehHdi = ehSeguradoraHdi(resultado.seguradora);
  // A Confirmação da HDI não exibe o produto: sem `produtoId` não dá para garantir Fit/Básico/Compreensiva.
  const produtoSemId = ehHdi && !resultado.produtoId?.trim();
  // CPF do vendedor logado (perfil do próprio usuário; nunca o de outro): pré-preenche, o vendedor pode corrigir.
  const { profile } = useAuth();
  const semDocumentoPadrao = ehTokio || ehAllianz || ehMapfre || ehBradesco || ehYelum || ehHdi;
  const [dados, setDados] = useState<DadosComplementaresTransmissao>(
    () =>
      inicial ?? {
        rg: "",
        dataEmissaoRg: "",
        orgaoEmissorRg: "",
        ...baseDoForm(f),
        mesmoEnderecoCorrespondencia: true,
        enderecoCorrespondencia: {
          cep: "",
          logradouro: "",
          numero: "",
          complemento: "",
          bairro: "",
          cidade: "",
          uf: "",
        },
        diaVencimentoDemaisParcelas: "",
        desejaReceberPropostaPorEmail: "Não",
        ...(ehBradesco ? { tipoLogradouro: tipoLogradouroDoEndereco(f.logradouro) } : {}),
        ...(ehYelum
          ? {
              tipoLogradouro: tipoLogradouroYelumDoEndereco(f.logradouro),
              ...(exigeCpfVendedor ? { cpfVendedor: cpfVendedorDigitos(profile?.cpf) } : {}),
              veiculoAlienado: f.alienado ? ("Sim" as const) : ("Não" as const),
            }
          : {}),
        ...(ehHdi ? { ufPlaca: ufPlacaDoEndereco(f.uf) } : {}),
        ...(ehAllianz ? { veiculoAlienado: f.alienado ? ("Sim" as const) : ("Não" as const) } : {}),
        ...(ehTokio
          ? { vencimentoPrimeiraParcela: vencimentoPadraoTokio(new Date(), formaPagamento) }
          : {}),
      },
  );
  const [erros, setErros] = useState<Erros>({});
  const endereco = useMemo(
    () =>
      [f.logradouro, f.bairro, f.cidade && f.uf ? `${f.cidade}/${f.uf}` : f.cidade || f.uf]
        .filter(Boolean)
        .join(" · "),
    [f.logradouro, f.bairro, f.cidade, f.uf],
  );

  function up<K extends keyof DadosComplementaresTransmissao>(
    key: K,
    value: DadosComplementaresTransmissao[K],
  ) {
    setDados((atual) => ({ ...atual, [key]: value }));
    setErros((atual) => ({ ...atual, [key]: undefined }));
  }

  function upPorto<K extends keyof CamposPorto>(key: K, value: CamposPorto[K]) {
    setDados((atual) => ({ ...atual, [key]: value }));
    setErros((atual) => ({ ...atual, [key]: undefined }));
  }

  function upAllianz<K extends keyof CamposAllianz>(key: K, value: CamposAllianz[K]) {
    setDados((atual) => ({ ...atual, [key]: value }));
    setErros((atual) => ({ ...atual, [key]: undefined }));
  }

  function upBradesco<K extends keyof CamposBradesco>(key: K, value: CamposBradesco[K]) {
    setDados((atual) => ({ ...atual, [key]: value }));
    setErros((atual) => ({ ...atual, [key]: undefined }));
  }

  function upYelum<K extends keyof CamposYelum>(key: K, value: CamposYelum[K]) {
    setDados((atual) => ({ ...atual, [key]: value }));
    setErros((atual) => ({ ...atual, [key]: undefined }));
  }

  function upHdi<K extends keyof CamposHdi>(key: K, value: CamposHdi[K]) {
    setDados((atual) => ({ ...atual, [key]: value }));
    setErros((atual) => ({ ...atual, [key]: undefined }));
  }

  function upMapfre<K extends keyof CamposMapfre>(key: K, value: CamposMapfre[K]) {
    setDados((atual) => ({ ...atual, [key]: value }));
    // O tipo de documento muda a regra do número: o erro antigo do número deixa de valer (revalida ao avançar).
    setErros((atual) => ({
      ...atual,
      [key]: undefined,
      ...(key === "tipoDocumento" ? { rg: undefined } : {}),
    }));
  }

  function upTokio<K extends keyof CamposTokio>(key: K, value: CamposTokio[K]) {
    setDados((atual) => ({ ...atual, [key]: value }));
    setErros((atual) => ({ ...atual, [key]: undefined }));
  }

  function upCorresp<K extends keyof DadosComplementaresTransmissao["enderecoCorrespondencia"]>(
    key: K,
    value: DadosComplementaresTransmissao["enderecoCorrespondencia"][K],
  ) {
    setDados((atual) => ({
      ...atual,
      enderecoCorrespondencia: { ...atual.enderecoCorrespondencia, [key]: value },
    }));
    setErros((atual) => ({
      ...atual,
      enderecoCorrespondencia: { ...(atual.enderecoCorrespondencia ?? {}), [key]: undefined },
    }));
  }

  function confirmar() {
    if (formaBloqueada || produtoSemId) return;
    const validacao = ehHdi
      ? validarDadosComplementaresHdi(dados)
      : ehYelum
        ? validarDadosComplementaresYelum(dados, resultado.seguradora)
        : ehBradesco
          ? validarDadosComplementaresBradesco(dados)
          : ehMapfre
            ? validarDadosComplementaresMapfre(dados, formaPagamento)
            : ehAllianz
              ? validarDadosComplementaresAllianz(dados)
              : ehTokio
                ? validarDadosComplementaresTokio(dados)
                : (ehPorto
                    ? dadosComplementaresTransmissaoPortoSchema
                    : dadosComplementaresTransmissaoSchema
                  ).safeParse(dados);
    if (!validacao.success) {
      const proximos: Erros = {};
      for (const issue of validacao.error.issues) {
        if (issue.path[0] === "enderecoCorrespondencia") {
          const chave = issue.path[1] as keyof ErrosEndereco;
          proximos.enderecoCorrespondencia = {
            ...(proximos.enderecoCorrespondencia ?? {}),
            [chave]: proximos.enderecoCorrespondencia?.[chave] ?? issue.message,
          };
          continue;
        }
        const key = issue.path[0] as keyof DadosComplementaresTransmissao;
        if (!proximos[key]) proximos[key] = issue.message as never;
      }
      setErros(proximos);
      return;
    }
    if (ehAllianz && ehParcelado(parcelas) && !dados.diaVencimentoDemaisParcelas) {
      setErros({ diaVencimentoDemaisParcelas: "Escolha o dia de vencimento das demais parcelas." });
      return;
    }
    onConfirmar(
      ehTokio
        ? { ...validacao.data, tipoLogradouro: tipoLogradouroDoEndereco(f.logradouro) }
        : validacao.data,
    );
  }

  const field = (
    key: keyof Omit<
      DadosComplementaresTransmissao,
      "enderecoCorrespondencia" | "mesmoEnderecoCorrespondencia"
    >,
    label: string,
    placeholder = "",
    inputMode?: "numeric",
    maxLength?: number,
    mascara?: (valor: string) => string,
  ) => (
    <div className="field-group">
      <label htmlFor={`transmissao-${key}`}>{label}</label>
      <input
        id={`transmissao-${key}`}
        className="input"
        value={String(dados[key] ?? "")}
        maxLength={maxLength}
        placeholder={placeholder}
        inputMode={inputMode}
        aria-invalid={Boolean(erros[key])}
        onChange={(e) => up(key, (mascara ? mascara(e.target.value) : e.target.value) as never)}
      />
      {erros[key] && (
        <span className="small" style={{ color: "var(--alert)" }}>
          {erros[key]}
        </span>
      )}
    </div>
  );

  const fieldCorresp = (
    key: keyof DadosComplementaresTransmissao["enderecoCorrespondencia"],
    label: string,
    placeholder = "",
    style?: CSSProperties,
    maxLength?: number,
  ) => (
    <div className="field-group" style={style}>
      <label htmlFor={`transmissao-corresp-${key}`}>{label}</label>
      <input
        id={`transmissao-corresp-${key}`}
        className="input"
        value={dados.enderecoCorrespondencia[key] ?? ""}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-invalid={Boolean(erros.enderecoCorrespondencia?.[key])}
        onChange={(e) => upCorresp(key, e.target.value)}
      />
      {erros.enderecoCorrespondencia?.[key] && (
        <span className="small" style={{ color: "var(--alert)" }}>
          {erros.enderecoCorrespondencia[key]}
        </span>
      )}
    </div>
  );

  return (
    <>
      <div style={{ marginBottom: 18 }}>
        <h2 style={{ margin: 0 }}>Dados complementares</h2>
        <div className="sub" style={{ margin: "4px 0 0" }}>
          Confira apenas os dados exigidos para transmitir a proposta à seguradora.
        </div>
      </div>

      <div className="acc-sol" data-tour="transmissao-resumo" style={{ marginBottom: 16 }}>
        <div className="row" style={{ gap: 28, flexWrap: "wrap", alignItems: "center" }}>
          <div>
            <span className="muted small">Cotação</span>
            <br />
            <strong>{f.nome || "—"}</strong>
          </div>
          <div>
            <span className="muted small">Seguradora</span>
            <br />
            <strong style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <SeguradoraBadge nome={marcaExibicaoCard(resultado)} tam="xs" />
              {marcaExibicaoCard(resultado)}
            </strong>
          </div>
          <div>
            <span className="muted small">Pagamento</span>
            <br />
            <strong>
              {formaPagamento} · {parcelas || "À vista"}
            </strong>
          </div>
          <div>
            <span className="muted small">Vigência</span>
            <br />
            <strong>
              {f.vigIni || "—"} a {f.vigFim || "—"}
            </strong>
          </div>
          <div>
            <span className="muted small">Modalidade</span>
            <br />
            <strong>
              {f.modalidade || "—"}
              {f.percentualAjuste ? ` · ${f.percentualAjuste}% FIPE` : ""}
            </strong>
          </div>
        </div>
      </div>

      <div className="acc-sec-t">Dados básicos do segurado</div>
      <div className="wizard-grid cols-3" data-tour="transmissao-dados">
        <div className="field-group">
          <label>CPF</label>
          <input className="input" value={f.cpf} disabled />
        </div>
        <div className="field-group">
          <label>Nome do segurado</label>
          <input className="input" value={f.nome} disabled />
        </div>
        {!semDocumentoPadrao && field("rg", "RG", "00.000.000-0")}
        {!semDocumentoPadrao &&
          field("dataEmissaoRg", "Data de emissão", "dd/mm/aaaa", "numeric", 10, mascararData)}
        {!semDocumentoPadrao && field("orgaoEmissorRg", "Órgão emissor", "SSP")}
        {field("email", "E-mail", "cliente@email.com")}
      </div>

      <div className="clt-note" style={{ marginBottom: 14 }}>
        <svg width="15" height="15">
          <use href="#i-info" />
        </svg>
        <div>
          O e-mail e o número do endereço são obrigatórios para transmitir; o e-mail é enviado ao
          Quiver na efetivação e os dois ficam salvos no cadastro do segurado. Telefone residencial
          e comercial vêm do cadastro do próprio Quiver — o robô não os preenche.
        </div>
      </div>

      <div className="acc-sec-t">Endereço residencial</div>
      <div className="wizard-grid cols-3">
        {field("cepResidencial", "CEP", "00000-000", "numeric")}
        <div className="field-group" style={{ gridColumn: "span 2" }}>
          <label>Endereço</label>
          <input className="input" value={endereco} disabled />
        </div>
        {field("numeroEndereco", "Número", "", undefined, 10)}
        {field("complementoEndereco", "Complemento (opcional)", "Apto, bloco…", undefined, 30)}
      </div>
      <div className="acc-pills" style={{ margin: "10px 0 20px" }}>
        <button
          type="button"
          className={"acc-pill" + (dados.mesmoEnderecoCorrespondencia ? " on" : "")}
          onClick={() => up("mesmoEnderecoCorrespondencia", !dados.mesmoEnderecoCorrespondencia)}
        >
          <svg width="13" height="13" style={{ marginRight: 4, verticalAlign: -2 }}>
            <use href={dados.mesmoEnderecoCorrespondencia ? "#i-check" : "#i-x"} />
          </svg>
          Endereço de correspondência é o mesmo
        </button>
      </div>
      {dados.mesmoEnderecoCorrespondencia ? (
        <div className="clt-note" style={{ marginBottom: 4 }}>
          <svg width="15" height="15">
            <use href="#i-info" />
          </svg>
          <div>
            A proposta e o boleto vão para o <strong>endereço residencial</strong> acima.
          </div>
        </div>
      ) : (
        <>
          <div
            className="clt-note"
            style={{ marginBottom: 10 }}
            data-testid="aviso-correspondencia"
          >
            <svg width="15" height="15">
              <use href="#i-info" />
            </svg>
            <div>
              Atenção: o robô envia sempre o <strong>endereço residencial</strong> também como
              correspondência. O endereço abaixo fica só registrado aqui.
            </div>
          </div>
          <div className="acc-sec-t">Endereço de correspondência</div>
          <div className="wizard-grid cols-3">
            {fieldCorresp("cep", "CEP", "00000-000")}
            {fieldCorresp("logradouro", "Endereço", "Rua, avenida…", { gridColumn: "span 2" })}
            {fieldCorresp("numero", "Número", "", undefined, 10)}
            {fieldCorresp("complemento", "Complemento (opcional)", "Apto, bloco…", undefined, 30)}
            {fieldCorresp("bairro", "Bairro")}
            {fieldCorresp("cidade", "Cidade")}
            {fieldCorresp("uf", "Estado", "UF")}
          </div>
        </>
      )}

      <div className="acc-sec-t">Dados complementares do veículo</div>
      <div className="wizard-grid cols-3">
        <div className="field-group" style={{ gridColumn: "span 3" }}>
          <label>Modelo</label>
          <input className="input" value={veiculoNome || "—"} disabled />
        </div>
        <div className="field-group">
          <label>Placa</label>
          <input className="input" value={f.placa} disabled />
        </div>
        {!semDocumentoPadrao && field("renavam", "Renavam", "11 dígitos", "numeric")}
        {!semDocumentoPadrao && field("corVeiculo", "Cor", "Ex.: Branco")}
      </div>

      {ehPorto && <TransmissaoDadosPorto dados={dados} erros={erros} onChange={upPorto} />}
      {ehTokio && <TransmissaoDadosTokio dados={dados} erros={erros} onChange={upTokio} />}
      {ehAllianz && (
        <TransmissaoDadosAllianz
          dados={dados}
          erros={erros}
          plano={resultado.nome ?? undefined}
          alienadoPadrao={f.alienado ? "Sim" : "Não"}
          onChange={upAllianz}
        />
      )}

      {ehMapfre && (
        <TransmissaoDadosMapfre
          dados={dados}
          erros={erros}
          nomeSegurado={f.nome}
          exigeDiaVencimento={exigeDiaVencimentoMapfre(resultado.seguradora, formaPagamento)}
          onChange={upMapfre}
        />
      )}

      {ehYelum && (
        <TransmissaoDadosYelum
          dados={dados}
          erros={erros}
          alienadoPadrao={f.alienado ? "Sim" : "Não"}
          seguradora={resultado.seguradora}
          onChange={upYelum}
        />
      )}

      {ehHdi && <TransmissaoDadosHdi dados={dados} erros={erros} onChange={upHdi} />}
      {produtoSemId && (
        <div className="clt-note" role="alert" data-testid="hdi-produto-sem-id">
          <svg width="15" height="15">
            <use href="#i-info" />
          </svg>
          <div>{ERRO_PRODUTO_SEM_ID_HDI}</div>
        </div>
      )}

      {ehBradesco && <TransmissaoDadosBradesco dados={dados} erros={erros} onChange={upBradesco} />}
      {formaBloqueada && (
        <div className="clt-note" role="alert" data-testid="bradesco-forma-nao-suportada">
          <svg width="15" height="15">
            <use href="#i-info" />
          </svg>
          <div>{AVISO_FORMA_NAO_SUPORTADA_BRADESCO}</div>
        </div>
      )}

      {!ehTokio && !ehMapfre && !ehBradesco && !ehYelum && !ehHdi && (
        <>
          <div className="acc-sec-t">Transmissão e envio</div>
          <div className="wizard-grid cols-3">
            <div className="field-group">
              <label htmlFor="transmissao-dia-vencimento">
                Dia de vencimento das demais parcelas
              </label>
              <select
                id="transmissao-dia-vencimento"
                className="input"
                value={dados.diaVencimentoDemaisParcelas}
                onChange={(e) => up("diaVencimentoDemaisParcelas", e.target.value)}
              >
                <option value="">Selecione</option>
                {Array.from({ length: 30 }, (_, i) => String(i + 1)).map((dia) => (
                  <option key={dia}>{dia}</option>
                ))}
              </select>
              {erros.diaVencimentoDemaisParcelas && (
                <span className="small" style={{ color: "var(--alert)" }}>
                  {erros.diaVencimentoDemaisParcelas}
                </span>
              )}
            </div>
            <div className="field-group">
              <label htmlFor="transmissao-receberPropostaPorEmail">
                Receber proposta/boleto por e-mail?
              </label>
              <select
                id="transmissao-receberPropostaPorEmail"
                className="input"
                value={dados.desejaReceberPropostaPorEmail}
                onChange={(e) =>
                  up("desejaReceberPropostaPorEmail", e.target.value as "Sim" | "Não")
                }
              >
                <option>Não</option>
                <option>Sim</option>
              </select>
            </div>
          </div>
        </>
      )}

      <div className="wizard-foot">
        <button className="btn btn-ghost" type="button" onClick={() => onVoltar(dados)}>
          <svg width="14" height="14">
            <use href="#i-chevron-left" />
          </svg>{" "}
          Voltar ao cálculo
        </button>
        <span className="spacer" />
        <button
          className="btn btn-yellow"
          type="button"
          onClick={confirmar}
          disabled={formaBloqueada}
        >
          <svg width="14" height="14">
            <use href="#i-check" />
          </svg>{" "}
          Efetivar
        </button>
      </div>
    </>
  );
}
