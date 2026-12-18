// Integração com a API real de cotação (Quiver — robô Playwright que
// preenche o portal da seguradora e devolve prêmios). Ver
// /Users/diego.gervasio/Documents/playwright/doc/EXTERNAL_API_GUIDE.md
// para o contrato completo do payload.
//
// Segue o mesmo padrão de server function de admin-users.functions.ts:
// client com service_role + validação manual do usuário via caller_token
// (a RLS de `cotacoes` não se aplica aqui porque o client é service_role).
import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { normalizePlaca } from "@/lib/masks";
import {
  SEGURADORA_QUIVER,
  SEGURADORAS_MOTO,
  acharAjusteCanonico,
  comissaoEditavel,
  nomeCanonicoSeguradora,
} from "@/lib/seguradora-canonica";
import {
  montarComplementosPayload,
  resolverComplementoTransmissao,
  resolverContatoTransmissao,
} from "@/lib/transmissao-contato";
import { camposPortoPayload, erroDeclaracoesPorto } from "@/lib/transmissao-porto";
import { campoSimulacao, roboSuportaSimulacao } from "@/lib/transmissao-simulacao";
import {
  camposBradescoPayload,
  camposPagamentoBradescoPayload,
  erroDadosBradesco,
  erroPagamentoBradesco,
} from "@/lib/transmissao-bradesco";
import {
  camposPagamentoYelumPayload,
  camposYelumPayload,
  erroDadosYelum,
  erroPagamentoYelum,
} from "@/lib/transmissao-yelum";
import { camposHdiPayload, erroDadosHdi } from "@/lib/transmissao-hdi";
import {
  camposMapfrePayload,
  camposPagamentoMapfrePayload,
  erroDadosMapfre,
  exigeDiaVencimentoMapfre,
  ehSeguradoraMapfre,
  normalizarDocumentoMapfre,
  erroPagamentoMapfre,
} from "@/lib/transmissao-mapfre";
import { camposAllianzPayload, erroDadosAllianz } from "@/lib/transmissao-allianz";
import { camposTokioPayload, erroDadosTokio } from "@/lib/transmissao-tokio";
import {
  camposPagamentoPayload,
  erroPagamentoPorto,
  ocultarNumerosLongos,
  type PagamentoTransmissao,
} from "@/lib/transmissao-pagamento";
import { camposPagamentoTokioPayload, erroPagamentoTokio } from "@/lib/transmissao-tokio-pagamento";
import { NIVEL_COBERTURA_OPCOES } from "@/components/venda/novo-lead/enumsCoberturas";
import {
  COMISSAO_MAX,
  COMISSAO_MIN,
  COMISSAO_SEM_APROVACAO_MIN,
} from "@/components/venda/novo-lead/ajusteSeguradora.schema";
import {
  calcularPremioTransmissao,
  type OpcaoIdentificador,
} from "@/components/venda/cotacoes/quiver-resultado";

function getAdmin() {
  const url =
    import.meta.env?.VITE_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.SELF_SUPABASE_URL;
  const serviceKey = process.env.SELF_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) throw new Error("Configuração do servidor ausente.");
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function assertDonoCotacao(
  admin: ReturnType<typeof getAdmin>,
  token: string,
  cotacaoId: string,
) {
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) throw new Error("Não autenticado.");
  const { data: cot, error: cotErr } = await admin
    .from("cotacoes")
    .select("id,responsavel_id")
    .eq("id", cotacaoId)
    .maybeSingle();
  if (cotErr) throw new Error(cotErr.message);
  if (!cot) throw new Error("Cotação não encontrada.");
  if (cot.responsavel_id !== userData.user.id) throw new Error("Permissão negada.");
  return userData.user.id;
}

const onlyDigits = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");
const simNao = (v: boolean | null | undefined) => (v ? "Sim" : "Não");
// Campos de valor monetário (appMorte/appInvalidez/danosMorais) são salvos com a
// máscara de exibição "R$ 50.000,00" (maskBRL, novo-lead/masks.ts); a Quiver exige
// só o número (ex.: "10000,00" ou "10.000,00") e rejeita com HTTP 422 se receber o
// prefixo "R$ " (jul/2026).
const semPrefixoMoeda = (v: string | null | undefined) => (v ?? "").replace(/^R\$\s*/, "").trim();

function mapSeguradoras(sel: string[] | null | undefined): string[] {
  return (sel ?? [])
    .map((s) => SEGURADORA_QUIVER[s.trim().toLowerCase()])
    .filter((s): s is string => !!s);
}

// yyyy-mm-dd (<input type=date>) -> DD/MM/AAAA (formato exigido pelo validator
// para proprietarioNascimento/principalCondutorNascimento).
function toDDMMYYYY(v: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : (v ?? "");
}

function normalizeText(v: string): string {
  return v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// Replica a classificação de complementares.relacaoSeguradoComProprietario
// do validator real (substring match case/acento-insensível) — decide se
// os dados do proprietário são exigidos e se podem ser Pessoa Jurídica.
const RELACOES_PROPRIETARIO_PF = [
  "conjuge",
  "ascendente",
  "descendente",
  "enteado",
  "irmao",
  "parente",
];
const RELACOES_PROPRIETARIO_PF_OU_PJ = [
  "empregado",
  "espolio",
  "executivo",
  "socio",
  "outros",
  "propria empresa",
  "empresas do mesmo grupo",
  "representantes legais",
  "alugados",
];
function exigeDadosProprietario(relacao: string): boolean {
  const n = normalizeText(relacao);
  return (
    RELACOES_PROPRIETARIO_PF.some((r) => n.includes(r)) ||
    RELACOES_PROPRIETARIO_PF_OU_PJ.some((r) => n.includes(r))
  );
}
function proprietarioPodeSerJuridica(relacao: string): boolean {
  const n = normalizeText(relacao);
  return RELACOES_PROPRIETARIO_PF_OU_PJ.some((r) => n.includes(r));
}

// Monta o payload no formato do EXTERNAL_API_GUIDE.md a partir das 5 tabelas
// filhas de `cotacoes`. O objeto `cobertura` (plano/franquia detalhados)
// ainda não tem coluna própria no schema — ver Fase 4 do plano "novo-lead:
// fechar com o protótipo v10"; fica com o default mais seguro/comum
// documentado no guia até existir.
export type CotacaoRow = {
  id: string;
  segurado: Record<string, unknown> | null;
  seguro: Record<string, unknown> | null;
  veiculo: Record<string, unknown> | null;
  perfil: Record<string, unknown> | null;
  coberturas: Record<string, unknown> | null;
};

// R.11 (revisão form vs robô Quiver, 2026-08): o robô aceita um campo
// `nomeHierarquico`, hoje nunca enviado pelo front — ele cai no fallback via
// env NOME_HIERARQUICO_DEFAULT (vazia no .env.example) e, na ausência dela,
// num valor hardcoded no POM do robô. Investigado sem sucesso um candidato
// óbvio no CoteCerto: não há, hoje, nenhum dado de "nome do responsável
// hierárquico da rede/franquia" atrelado à cotação — a hierarquia interna do
// CoteCerto (profiles.superior_id, ver migrations g1_2/h5/h6) modela cargo e
// cadeia de aprovação, não guarda um "nome" solto que corresponda claramente
// a esse campo do robô. Também não há campo de razão social de
// franquia/supervisor no wizard novo-lead. Decisão: NÃO inventar valor aqui;
// aguardar definição de produto sobre o que "nomeHierarquico" deveria
// representar no domínio da Quiver antes de implementar o envio.
// cobertura.assistencia24h/carroReserva são enum estrito na Quiver (só os 4
// valores de NIVEL_COBERTURA_OPCOES). Cotações antigas, criadas antes desse
// enum existir, podem ter valores legados salvos no banco que nunca foram
// migrados (ex.: assist_24="Básica" — feminino, de um select anterior com
// "Básica/Intermediária/Premium"; carro_reserva="7 dias", de um select
// anterior com "Não/7/15/30 dias" — ver comentário em enumsCoberturas.ts).
// Um valor "truthy" mas inválido passava direto pro payload e a Quiver
// rejeitava a cotação inteira com "deve ser um dos valores: ..." — cai aqui
// no mesmo fallback usado para valor ausente/vazio.
function nivelCoberturaValido(valor: unknown): string {
  return NIVEL_COBERTURA_OPCOES.includes(valor as (typeof NIVEL_COBERTURA_OPCOES)[number])
    ? (valor as string)
    : "Não contratada";
}

/** Ajuste de coberturas de UMA seguradora (V12.3.7) — só os campos não nulos
 * sobrepõem o `cobertura` global; valores fora do enum são ignorados. */
export type AjusteCoberturaQuiver = {
  franquia_primeira_opcao?: string | null;
  franquia_segunda_opcao?: string | null;
  vidros?: string | null;
  carro_reserva?: string | null;
  /** Comissão % (10 a 30; abaixo de 20 só com aprovação) — o robô lê `cobertura.comissaoPercentual`. */
  comissao_pct?: number | string | null;
};

const nivelAjusteValido = (v: unknown): v is string =>
  NIVEL_COBERTURA_OPCOES.includes(v as (typeof NIVEL_COBERTURA_OPCOES)[number]);

function sobreporAjuste<T extends object>(
  cobertura: T,
  ajuste: AjusteCoberturaQuiver | null | undefined,
): T {
  if (!ajuste) return cobertura;
  const out: Record<string, unknown> = { ...(cobertura as Record<string, unknown>) };
  if (ajuste.franquia_primeira_opcao) out.franquiaPrimeiraOpcao = ajuste.franquia_primeira_opcao;
  if (ajuste.franquia_segunda_opcao) out.franquiaSegundaOpcao = ajuste.franquia_segunda_opcao;
  if (nivelAjusteValido(ajuste.vidros)) out.vidrosFarosRetrovisores = ajuste.vidros;
  if (nivelAjusteValido(ajuste.carro_reserva)) out.carroReserva = ajuste.carro_reserva;
  if (ajuste.comissao_pct != null && ajuste.comissao_pct !== "") {
    const c = Number(ajuste.comissao_pct);
    if (Number.isFinite(c) && c >= COMISSAO_MIN && c <= COMISSAO_MAX) out.comissaoPercentual = c;
  }
  return out as T;
}

/**
 * Comissão abaixo de 20% só segue ao robô se existir solicitação APROVADA
 * para aquela cotação+seguradora com exatamente esse valor. Sem isso o valor
 * é descartado (o portal usa o padrão dele). `aprovadas` = valores aprovados.
 */
export function ajusteSemComissaoNaoAprovada<T extends AjusteCoberturaQuiver>(
  ajuste: T,
  aprovadas: number[],
): T {
  if (ajuste.comissao_pct == null || ajuste.comissao_pct === "") return ajuste;
  const c = Number(ajuste.comissao_pct);
  if (!Number.isFinite(c) || c >= COMISSAO_SEM_APROVACAO_MIN) return ajuste;
  return aprovadas.some((a) => Number(a) === c) ? ajuste : { ...ajuste, comissao_pct: null };
}

export function montarPayloadQuiver(cot: CotacaoRow, ajuste?: AjusteCoberturaQuiver | null) {
  const s = cot.segurado ?? {};
  const sg = cot.seguro ?? {};
  const v = cot.veiculo ?? {};
  const p = cot.perfil ?? {};
  const c = cot.coberturas ?? {};

  const condutorMesmo = (p.condutor_mesmo as boolean | null) ?? true;
  const alienado = (v.alienado as boolean | null) ?? false;
  const ehMoto = sg.ramo === "Moto";
  // Moto: só 6 seguradoras existem no portal; filtra no servidor também (rascunho antigo).
  const seguradorasQuiver = mapSeguradoras(sg.seguradoras_sel as string[]).filter(
    (s) => !ehMoto || SEGURADORAS_MOTO.has(s),
  );

  return {
    id: cot.id,
    segurado: {
      cpf: onlyDigits(s.cpf_cnpj as string),
      // Opcional (V12.x): só envia quando houver valor; nunca copia o nome.
      ...(((s.nome_social as string) ?? "").trim()
        ? { nomeSocial: ((s.nome_social as string) ?? "").trim() }
        : {}),
      telefone: onlyDigits((s.celular as string) || (s.tel_res as string)),
      email: s.email ?? "",
      cep: onlyDigits(s.cep as string),
      nome: s.nome ?? undefined,
      sexo: s.sexo ?? undefined,
      estadoCivil: s.estado_civil ?? undefined,
    },
    seguro: {
      tipo: (sg.tipo_seguro as string) || "Seguro novo",
      seguradorasDisponiveis: seguradorasQuiver.length ? seguradorasQuiver : undefined,
      // Bloco "Dados da apólice anterior" (StepSeguro, obrigatório quando
      // tipoSeguro contém "Renovação" — ver R.8 do plano de revisão
      // form-vs-robô). seguradoraAnterior/apoliceAnterior reaproveitam as
      // colunas legadas cia_atual/apolice_atual; as outras 5 vieram na
      // migration 20260817010000_cotacao_seguro_apolice_anterior_full.sql.
      ...(((sg.tipo_seguro as string) || "").includes("Renovação")
        ? {
            seguradoraAnterior: (sg.cia_atual as string) || undefined,
            sucursalAnterior: (sg.sucursal_anterior as string) || undefined,
            apoliceAnterior: (sg.apolice_atual as string) || undefined,
            coberturaAnterior: (sg.cobertura_anterior as string) || undefined,
            statusApoliceAnterior: (sg.status_apolice_anterior as string) || undefined,
            inicioVigenciaAnterior: sg.inicio_vigencia_anterior
              ? toDDMMYYYY(sg.inicio_vigencia_anterior as string)
              : undefined,
            fimVigenciaAnterior: sg.fim_vigencia_anterior
              ? toDDMMYYYY(sg.fim_vigencia_anterior as string)
              : undefined,
          }
        : {}),
    },
    veiculo: {
      placa: normalizePlaca(v.placa as string | null | undefined),
      // Mult Moto no robô (veiculo.tipoProduto, PR playwright#59); sem o campo = carro.
      ...(ehMoto ? { tipoProduto: "moto" } : {}),
      // zeroKm mapeado no robô em 17/08/2026 (#Padrao2000_Zerokm) — nem
      // sempre aparece no portal (depende do veículo resolvido pela placa),
      // mas quando aparece exige resposta; enviamos sempre, igual
      // chassiRemarcado/financiado. dataSaidaConcessionaria/odometro só
      // podem ir quando zeroKm='Sim' (o validador do robô rejeita se vierem
      // com zeroKm='Não') e são obrigatórios nesse caso.
      zeroKm: simNao(v.zero_km as boolean),
      ...(v.zero_km
        ? {
            dataSaidaConcessionaria: toDDMMYYYY(v.data_saida_concessionaria as string),
            odometro: onlyDigits(v.odometro as string),
          }
        : {}),
      chassiRemarcado: simNao(v.chassi_remarcado as boolean),
      financiado: simNao(alienado),
      ...(alienado && v.banco ? { alienacaoFiduciaria: v.banco as string } : {}),
      antifurto: (v.antifurto as string) || "Não",
      // sub-campos por seguradora (bloqueadorAllianz, rastreadorPorto etc.)
      ...((v.antifurto_detalhes as Record<string, string> | null) ?? {}),
      ...(v.possui_antifurto_porto != null
        ? { possuiAntifurtoPorto: simNao(v.possui_antifurto_porto as boolean) }
        : {}),
      cepPernoite: onlyDigits(p.cep_pernoite as string),
      // O portal só mostra 2 CEPs (residencial e pernoite); o validator do robô
      // ainda exige cepCirculacao, então vai sempre o pernoite (a coluna
      // cotacao_veiculo.cep_circulacao legada é ignorada).
      cepCirculacao: onlyDigits(p.cep_pernoite as string),
      kmMes: onlyDigits(v.km_mensal as string),
      tipoUso: (v.tipo_uso as string) || "Particular",
      usoTrabalho: (v.uso_trabalho as string) || "Não trabalha",
      usoEstudo: (v.uso_estudo as string) || "Não estuda",
      ...((v.tipo_uso as string) === "Particular" || !v.tipo_uso
        ? { usoComercialDoisOuMaisDias: simNao(v.uso_comercial_dois_dias as boolean) }
        : {}),
      // categoriaTaxi/utilizacaoLocadora ficam sempre editáveis na UI (igual
      // ao protótipo), mas a Quiver rejeita se enviados com tipoUso diferente
      // do exigido — por isso o guard também confere tipo_uso, não só o valor.
      ...(v.tipo_uso === "Táxi" && v.categoria_taxi
        ? { categoriaTaxiVeiculo: v.categoria_taxi as string }
        : {}),
      ...(v.tipo_uso === "Locadora (Contrato)" && v.utilizacao_locadora
        ? { utilizacaoLocadoraContrato: v.utilizacao_locadora as string }
        : {}),
      ...(v.isencao_imposto ? { isencaoImposto: v.isencao_imposto as string } : {}),
      ...(v.hdi_seguros_basico != null
        ? { hdiSegurosBasico: simNao(v.hdi_seguros_basico as boolean) }
        : {}),
      ...(v.pcd_cnh_especial != null
        ? { pcdCnhEspecial: simNao(v.pcd_cnh_especial as boolean) }
        : {}),
      ...(v.pcd_cnh_especial && v.valor_adaptacao_pcd
        ? { valorAdaptacaoPcd: semPrefixoMoeda(v.valor_adaptacao_pcd as string) }
        : {}),
      ...(v.blindagem != null ? { blindagem: simNao(v.blindagem as boolean) } : {}),
      ...(v.blindagem
        ? {
            coberturaBlindagem: v.cobertura_blindagem as string,
            valorBlindagem: semPrefixoMoeda(v.valor_blindagem as string),
            comFranquia: simNao(v.com_franquia_blindagem as boolean),
          }
        : {}),
      ...(v.kit_gas != null ? { kitGas: simNao(v.kit_gas as boolean) } : {}),
      ...(v.kit_gas
        ? {
            coberturaKitGas: simNao(v.cobertura_kit_gas as boolean),
            ...(v.cobertura_kit_gas
              ? { valorKitGas: semPrefixoMoeda(v.valor_kit_gas as string) }
              : {}),
            comFranquiaKitGas: simNao(v.com_franquia_kit_gas as boolean),
          }
        : {}),
      ...(v.acessorios != null ? { acessorios: simNao(v.acessorios as boolean) } : {}),
      ...(v.acessorios
        ? {
            kitacessorios: simNao(v.kit_acessorios as boolean),
            opcionais: simNao(v.opcionais as boolean),
            equipamentos: simNao(v.equipamentos as boolean),
            ...Object.fromEntries(
              Object.entries((v.acessorios_detalhes as Record<string, string> | null) ?? {}).map(
                ([k, val]) => [k, semPrefixoMoeda(val)],
              ),
            ),
          }
        : {}),
      // Só enviado se preenchido — o robô usa o valor quando o portal não
      // consegue inferir o Tipo de Câmbio sozinho pela placa (ex.: FRI0481);
      // sem valor aqui e o portal exigindo, a cotação falha no robô com erro
      // apontando o campo pendente.
      ...(v.tipo_cambio ? { tipoCambio: v.tipo_cambio as string } : {}),
      ...(v.leilao ? { historicoLeilao: v.leilao as string } : {}),
    },
    complementares: {
      tipoGaragem: (p.tipo_garagem as string) || "Não",
      relacaoSeguradoProprietario: simNao((p.seg_proprietario as boolean | null) ?? true),
      ...(p.seg_proprietario === false && p.relacao_com_proprietario
        ? (() => {
            const relacao = p.relacao_com_proprietario as string;
            if (!exigeDadosProprietario(relacao)) {
              return { relacaoSeguradoComProprietario: relacao };
            }
            const podeSerJuridica = proprietarioPodeSerJuridica(relacao);
            const ehJuridica = podeSerJuridica && p.proprietario_tipo_pessoa === "Jurídica";
            return {
              relacaoSeguradoComProprietario: relacao,
              ...(podeSerJuridica
                ? { proprietarioTipoPessoa: (p.proprietario_tipo_pessoa as string) || "Física" }
                : {}),
              proprietarioNome: (p.proprietario_nome as string) ?? "",
              ...(ehJuridica
                ? { proprietarioCnpj: onlyDigits(p.proprietario_cnpj as string) }
                : {
                    proprietarioCpf: onlyDigits(p.proprietario_cpf as string),
                    proprietarioSexo: (p.proprietario_sexo as string) ?? "",
                    proprietarioNascimento: toDDMMYYYY(p.proprietario_nascimento as string),
                    proprietarioEstadoCivil: (p.proprietario_estado_civil as string) ?? "",
                    ...(p.proprietario_nome_social
                      ? { proprietarioNomeSocial: p.proprietario_nome_social as string }
                      : {}),
                  }),
            };
          })()
        : {}),
      principalCondutor: simNao(condutorMesmo),
      ...(!condutorMesmo
        ? {
            principalCondutorRelacaoSegurado: (p.cond_relacao as string) || "Outro(s)",
            principalCondutorCpf: onlyDigits(p.cond_cpf as string),
            principalCondutorNome: p.cond_nome ?? "",
            ...(p.cond_nome_social
              ? { principalCondutorNomeSocial: p.cond_nome_social as string }
              : {}),
            principalCondutorSexo: p.cond_sexo ?? "",
            principalCondutorNascimento: toDDMMYYYY(p.cond_nasc as string),
            principalCondutorEstadoCivil: p.cond_estado_civil ?? "",
          }
        : {}),
      tipoResidencia: (p.tipo_residencia as string) || "Casa",
      // ramoAtividadeComercialProfissional/profissaoPrincipalCondutor: exigidos
      // pela Quiver quando tipoUso <> "Particular", proibidos quando é
      // "Particular" — nunca enviar os dois casos ao mesmo tempo.
      ...(v.tipo_uso && v.tipo_uso !== "Particular"
        ? {
            ...(p.tipo_atividade_empresa
              ? { tipoAtividadeEmpresa: p.tipo_atividade_empresa as string }
              : {}),
            ramoAtividadeComercialProfissional: (p.ramo_atividade as string) || "",
            profissaoPrincipalCondutor: (p.profissao_principal_condutor as string) || "",
          }
        : {}),
      seguroCorretorProximo: simNao(p.seguro_corretor_proximo as boolean),
      // condutoresQueUtilizam é campo de `complementares` na Quiver (não de
      // `veiculo`, apesar de guardado em cotacao_veiculo) — só enviar quando
      // aplicável evita HTTP 422 por campo desconhecido.
      ...((v.tipo_uso === "Transporte por aplicativos - Veículo próprio" ||
        v.tipo_uso === "Transporte de funcionários") &&
      v.condutores_que_utilizam
        ? { condutoresQueUtilizam: v.condutores_que_utilizam as string }
        : {}),
      pessoas17a25: simNao(p.jovens_18_25 as boolean),
      // complementares.jovensCondutores — só aceito pela Quiver quando
      // pessoas17a25="Sim" (senão HTTP 422). `nome` não existe no payload do
      // robô — é só identificador de UX no front (types.ts).
      ...(p.jovens_18_25
        ? {
            jovensCondutores: (
              (p.jovens_18_25_detalhes as
                | {
                    idade?: string;
                    sexo?: string;
                    reside?: string;
                    filhoOuFuncionarioPrincipalCondutor?: string;
                  }[]
                | null) ?? []
            ).map((j) => ({
              idade: j.idade ?? "",
              ...(j.sexo ? { sexo: j.sexo } : {}),
              ...(j.reside ? { reside: j.reside } : {}),
              ...(j.filhoOuFuncionarioPrincipalCondutor
                ? { filhoOuFuncionarioPrincipalCondutor: j.filhoOuFuncionarioPrincipalCondutor }
                : {}),
            })),
          }
        : {}),
    },
    cobertura: sobreporAjuste(
      {
        plano: (c.tipo_cobertura as string) || "Fácil",
        ...(c.modalidade ? { modalidade: c.modalidade as string } : {}),
        ...(c.percentual_ajuste ? { percentualAjuste: c.percentual_ajuste as string } : {}),
        ...(c.franquia_primeira_opcao
          ? { franquiaPrimeiraOpcao: c.franquia_primeira_opcao as string }
          : {}),
        ...(c.franquia_segunda_opcao
          ? { franquiaSegundaOpcao: c.franquia_segunda_opcao as string }
          : {}),
        danosMateriaisTerceiros: c.rcf_dm === "" ? undefined : (c.rcf_dm ?? undefined),
        danosCorporaisTerceiros: c.rcf_dc === "" ? undefined : (c.rcf_dc ?? undefined),
        ...(c.app_morte ? { appMortePorPassageiro: semPrefixoMoeda(c.app_morte as string) } : {}),
        ...(c.app_invalidez
          ? { appInvalidezPorPassageiro: semPrefixoMoeda(c.app_invalidez as string) }
          : {}),
        ...(c.danos_morais ? { danosMorais: semPrefixoMoeda(c.danos_morais as string) } : {}),
        ...(c.despesas_extras ? { despesasExtras: c.despesas_extras as string } : {}),
        // cobertura.valorDeterminado só é aceito pela Quiver com
        // modalidade="Valor Determinado" (reaproveita a coluna casco_valor,
        // ver Onda 2 do plano de integração dos 7 campos — 2026-08).
        ...(c.modalidade === "Valor Determinado" && c.casco_valor
          ? { valorDeterminado: semPrefixoMoeda(c.casco_valor as string) }
          : {}),
        // pequenosReparos: boolean no CoteCerto, string na Quiver.
        pequenosReparos: (c.pequenos_reparos as boolean) ? "Contratado" : "Não contratada",
        ...(c.vidros != null ? { vidrosFarosRetrovisores: c.vidros as string } : {}),
        // Enum obrigatório na Quiver (aceita só "Não contratada"/"Básico"/
        // "Intermediário"/"Superior") — diferente dos demais campos opcionais
        // acima, não pode ficar ausente do payload quando vazio/nulo no banco
        // (rascunho não visitado na etapa Coberturas, ou string vazia salva por
        // engano): a Quiver rejeita a cotação inteira com "deve ser um dos
        // valores: ..." quando a chave simplesmente não existe no JSON. Mesmo
        // padrão de fallback explícito já usado em `pequenosReparos` acima.
        assistencia24h: nivelCoberturaValido(c.assist_24),
        carroReserva: nivelCoberturaValido(c.carro_reserva),
        ...(c.mais_assistencias
          ? {
              maisAssistencias: "Sim",
              ...(() => {
                // maisAssistenciasSeguradoras exige que a seguradora esteja em
                // seguro.seguradorasDisponiveis (quando enviado) — omitir em vez
                // de arriscar HTTP 422 se não conseguir canonicalizar/validar.
                const canon = mapSeguradoras([c.mais_assistencias_seguradora as string])[0];
                if (!canon) return {};
                if (seguradorasQuiver.length && !seguradorasQuiver.includes(canon)) return {};
                return { maisAssistenciasSeguradoras: canon };
              })(),
            }
          : {}),
      },
      ajuste,
    ),
  };
}

type EnviarCotacaoPayload = {
  cotacaoId: string;
  caller_token: string;
  /** Recálculo de uma seguradora só: aplica o ajuste guardado dela (V12.3.7). */
  seguradoraAjuste?: string;
};

/** Cliente com o JWT do usuário (`caller_token`, já validado por
 * `assertDonoCotacao` antes de ser usado): as RPCs do ajuste dependem de
 * `auth.uid()`. Usa só a anon key — não precisa da service_role. */
function getComoUsuario(token: string) {
  const url =
    import.meta.env?.VITE_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.SELF_SUPABASE_URL;
  const anonKey = import.meta.env?.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error("Configuração do servidor ausente.");
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

type RpcCliente = {
  rpc: (
    fn: "marcar_ajuste_aplicado" | "marcar_ajustes_nao_aplicados",
    args: { p_cotacao_id: string; p_seguradora?: string },
  ) => PromiseLike<{ error: { message: string } | null }>;
};

/**
 * Marca aplicado/não aplicado DEPOIS do envio ao robô ter dado certo. Falha
 * aqui NUNCA propaga: o envio já aconteceu e um erro na UI faria o vendedor
 * reenviar (cotação duplicada no portal). Devolve `false` se não conseguiu.
 */
export async function marcarAjustesAposEnvio(
  cliente: RpcCliente,
  cotacaoId: string,
  seguradoraAjuste: string | undefined,
  temAjuste: boolean,
): Promise<boolean> {
  try {
    if (seguradoraAjuste && !temAjuste) return true;
    const { error } = seguradoraAjuste
      ? await cliente.rpc("marcar_ajuste_aplicado", {
          p_cotacao_id: cotacaoId,
          p_seguradora: seguradoraAjuste,
        })
      : await cliente.rpc("marcar_ajustes_nao_aplicados", { p_cotacao_id: cotacaoId });
    if (error) {
      console.error("[quiver] envio ok, mas falhou marcar ajustes:", error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.error(
      "[quiver] envio ok, mas falhou marcar ajustes:",
      e instanceof Error ? e.message : "erro",
    );
    return false;
  }
}

/** Envia a cotação ao robô Quiver (service role). Quem chama já autorizou o acesso. */
async function enviarParaQuiver(
  admin: ReturnType<typeof getAdmin>,
  cotacaoId: string,
  seguradoraAjuste: string | undefined,
  opcoes?: { isolarSeguradora?: boolean },
): Promise<{ ajuste: AjusteCoberturaQuiver | null; seguradoraLinha: string | undefined }> {
  const apiUrl = process.env.SELF_QUIVER_API_URL;
  if (!apiUrl) throw new Error("SELF_QUIVER_API_URL não configurada.");

  const { data: cot, error: cotErr } = await admin
    .from("cotacoes")
    .select(
      "id," +
        "segurado:cotacao_segurado(*)," +
        "seguro:cotacao_seguro(*)," +
        "veiculo:cotacao_veiculo(*)," +
        "perfil:cotacao_perfil(*)," +
        "coberturas:cotacao_coberturas(*)",
    )
    .eq("id", cotacaoId)
    .maybeSingle();
  if (cotErr) throw new Error(cotErr.message);
  if (!cot) throw new Error("Cotação não encontrada.");

  // Busca tolerante: compara o canônico de cada linha da cotação com o do
  // pedido (aceita linhas antigas gravadas com nome de exibição, ex. "Porto").
  let ajuste: AjusteCoberturaQuiver | null = null;
  let seguradoraLinha: string | undefined;
  if (seguradoraAjuste) {
    const { data: linhas, error: ajErr } = await admin
      .from("cotacao_seguradora_ajustes")
      .select(
        "seguradora,franquia_primeira_opcao,franquia_segunda_opcao,vidros,carro_reserva,comissao_pct",
      )
      .eq("cotacao_id", cotacaoId);
    if (ajErr) throw new Error(ajErr.message);
    const achada = acharAjusteCanonico(linhas ?? [], seguradoraAjuste);
    if (achada) {
      seguradoraLinha = achada.seguradora;
      const { data: aprov, error: aprErr } = await admin
        .from("comissao_solicitacoes")
        .select("seguradora,comissao_pct")
        .eq("cotacao_id", cotacaoId)
        .eq("status", "aprovada");
      if (aprErr) throw new Error(aprErr.message);
      const alvo = nomeCanonicoSeguradora(achada.seguradora);
      const aprovadas = (aprov ?? [])
        .filter((r) => nomeCanonicoSeguradora(r.seguradora) === alvo)
        .map((r) => Number(r.comissao_pct));
      // O portal não deixa editar a comissão de algumas seguradoras: nunca envia o valor
      // (linha antiga ou gravada direto pela RPC) para elas.
      ajuste = comissaoEditavel(achada.seguradora)
        ? ajusteSemComissaoNaoAprovada(achada, aprovadas)
        : { ...achada, comissao_pct: null };
    }
  }
  let cotEnvio = cot as unknown as CotacaoRow;
  if (opcoes?.isolarSeguradora && seguradoraAjuste) {
    // recálculo automático pós-aprovação: só esta seguradora (como "recalcular só esta")
    cotEnvio = {
      ...cotEnvio,
      seguro: { ...(cotEnvio.seguro ?? {}), seguradoras_sel: [seguradoraAjuste] },
    };
  }
  const payload = montarPayloadQuiver(cotEnvio, ajuste);

  let res: Response;
  try {
    res = await fetch(`${apiUrl}/cotacao`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error("Não foi possível conectar à API de cotação (Quiver).");
  }

  if (res.status !== 201) {
    let details: string[] = [];
    try {
      // Formato real da API (validateCotacao.ts): { error: { code, message, details: string[] } }.
      // Não é { details, error: string } — ler assim fazia `[body.error]` virar um array com o
      // OBJETO de erro inteiro, e o .join(...) mais abaixo coagia isso pra "[object Object]"
      // em vez da mensagem de validação real (ex.: "Campo veiculo.kmMes é obrigatório").
      const body = (await res.json()) as {
        error?: { code?: string; message?: string; details?: string[] };
      };
      details = body.error?.details?.length
        ? body.error.details
        : body.error?.message
          ? [body.error.message]
          : [];
    } catch {
      /* resposta sem JSON — segue sem detalhes */
    }
    throw new Error(
      details.length
        ? `Cotação rejeitada pela Quiver: ${details.join("; ")}`
        : `Falha ao enviar cotação (HTTP ${res.status}).`,
    );
  }

  const { error: updErr } = await admin
    .from("cotacoes")
    .update({ status: "enviada_quiver", quiver_enviado_em: new Date().toISOString() })
    .eq("id", cotacaoId);
  if (updErr) throw new Error(updErr.message);
  return { ajuste, seguradoraLinha };
}

/** Limpa a falha registrada do cálculo automático (novo sucesso/recálculo manual). */
async function limparCalculoErroComissao(
  admin: ReturnType<typeof getAdmin>,
  cotacaoId: string,
  seguradora: string,
) {
  const { error } = await admin
    .from("comissao_solicitacoes")
    .update({ calculo_erro: null, calculo_erro_em: null })
    .eq("cotacao_id", cotacaoId)
    .eq("seguradora", seguradora)
    .not("calculo_erro", "is", null);
  if (error) console.error("[quiver] falha ao limpar calculo_erro:", error.message);
}

type CalcularAposAprovacaoPayload = { solicitacaoId: string; caller_token: string };

/**
 * Disparado pelo front do APROVADOR logo após `aprovar_comissao_baixa`: o
 * servidor não confia no front — relê a solicitação, confere que está
 * aprovada e foi resolvida por quem chama, e só então recalcula (service role)
 * aquela cotação+seguradora para o solicitante. O ajuste (comissão aprovada)
 * é lido do banco. Marca o ajuste como aplicado ao fim (o vendedor usa isso
 * como sinal de "cálculo disparado"). Idempotente: ajuste já aplicado = no-op.
 */
export const calcularAposAprovacaoComissao = createServerFn({ method: "POST" })
  .inputValidator((data: CalcularAposAprovacaoPayload) => {
    if (!data?.solicitacaoId || !/^[0-9a-f-]{36}$/i.test(data.solicitacaoId))
      throw new Error("solicitacaoId inválido.");
    if (!data?.caller_token) throw new Error("Sem token.");
    return data;
  })
  .handler(async ({ data }) => {
    const admin = getAdmin();
    const { data: u, error: uErr } = await admin.auth.getUser(data.caller_token);
    if (uErr || !u.user) throw new Error("Não autenticado.");
    const { data: sol, error: sErr } = await admin
      .from("comissao_solicitacoes")
      .select("id,cotacao_id,seguradora,comissao_pct,status,resolvido_por")
      .eq("id", data.solicitacaoId)
      .maybeSingle();
    if (sErr) throw new Error(sErr.message);
    if (!sol) throw new Error("Solicitação não encontrada.");
    if (sol.status !== "aprovada") throw new Error("Solicitação não está aprovada.");
    if (sol.resolvido_por !== u.user.id) throw new Error("Permissão negada.");

    const { data: cot, error: cErr } = await admin
      .from("cotacoes")
      .select("status")
      .eq("id", sol.cotacao_id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cot || cot.status === "proposta" || cot.status === "aceita")
      throw new Error("Cotação não aceita mais recálculo.");

    const { data: aj, error: ajErr } = await admin
      .from("cotacao_seguradora_ajustes")
      .select("comissao_pct,aplicado_em")
      .eq("cotacao_id", sol.cotacao_id)
      .eq("seguradora", sol.seguradora)
      .maybeSingle();
    if (ajErr) throw new Error(ajErr.message);
    if (!aj || Number(aj.comissao_pct) !== Number(sol.comissao_pct))
      throw new Error("Ajuste da comissão aprovada não encontrado.");
    if (aj.aplicado_em) return { ok: true as const, jaAplicado: true as const };

    try {
      await enviarParaQuiver(admin, sol.cotacao_id, sol.seguradora, { isolarSeguradora: true });
    } catch (e) {
      // Persiste a falha: o vendedor vê "Recalcular" em vez de ficar esperando.
      const msg = (e instanceof Error ? e.message : "erro desconhecido").slice(0, 500);
      const { error: gErr } = await admin
        .from("comissao_solicitacoes")
        .update({ calculo_erro: msg, calculo_erro_em: new Date().toISOString() })
        .eq("id", sol.id);
      if (gErr) console.error("[quiver] falha ao gravar calculo_erro:", gErr.message);
      throw e;
    }
    await limparCalculoErroComissao(admin, sol.cotacao_id, sol.seguradora);
    const { error: mErr } = await admin
      .from("cotacao_seguradora_ajustes")
      .update({ aplicado_em: new Date().toISOString() })
      .eq("cotacao_id", sol.cotacao_id)
      .eq("seguradora", sol.seguradora);
    if (mErr)
      console.error("[quiver] cálculo disparado, mas falhou marcar aplicado:", mErr.message);
    return { ok: true as const, jaAplicado: false as const };
  });

export const enviarCotacaoQuiver = createServerFn({ method: "POST" })
  .inputValidator((data: EnviarCotacaoPayload) => {
    if (!data?.cotacaoId) throw new Error("cotacaoId obrigatório.");
    if (!data?.caller_token) throw new Error("Sem token.");
    if (
      data.seguradoraAjuste !== undefined &&
      (typeof data.seguradoraAjuste !== "string" ||
        data.seguradoraAjuste.length < 1 ||
        data.seguradoraAjuste.length > 60)
    )
      throw new Error("seguradoraAjuste inválida.");
    return data;
  })
  .handler(async ({ data }) => {
    const admin = getAdmin();
    await assertDonoCotacao(admin, data.caller_token, data.cotacaoId);

    const { ajuste, seguradoraLinha } = await enviarParaQuiver(
      admin,
      data.cotacaoId,
      data.seguradoraAjuste,
    );

    if (data.seguradoraAjuste)
      await limparCalculoErroComissao(
        admin,
        data.cotacaoId,
        nomeCanonicoSeguradora(data.seguradoraAjuste),
      );

    // V12.3.7: só depois do envio dar certo. Recálculo de uma seguradora marca
    // o ajuste dela como aplicado; recálculo geral marca todos como não aplicados.
    let ajustesMarcados = true;
    try {
      ajustesMarcados = await marcarAjustesAposEnvio(
        getComoUsuario(data.caller_token) as unknown as RpcCliente,
        data.cotacaoId,
        // nome exato da linha achada (a RPC casa por igualdade); sem ajuste, o canônico
        seguradoraLinha ??
          (data.seguradoraAjuste ? nomeCanonicoSeguradora(data.seguradoraAjuste) : undefined),
        !!ajuste,
      );
    } catch {
      ajustesMarcados = false;
    }

    return { ok: true, ajustesMarcados };
  });

type Segurado = {
  cpf_cnpj?: string | null;
  nome?: string | null;
  celular?: string | null;
  cep?: string | null;
  numero?: string | null;
  complemento?: string | null;
  email?: string | null;
};

type VeiculoTransmissao = {
  renavam?: string | null;
  cor?: string | null;
  chassi_remarcado?: boolean | null;
  alienado?: boolean | null;
};

type TransmitirPropostaPayload = {
  cotacaoId: string;
  caller_token: string;
  /** Seguradora do card escolhido pelo cliente (ex.: "Suhai"). */
  seguradora: string;
  /** Forma de pagamento escolhida (ex.: "Boleto Bancário"). */
  formaPagamento: string;
  /** Parcelamento escolhido: "À vista", "2x" … "12x". */
  parcelas?: string;
  /** Código do produto no portal (ex.: "10290_81") — chave exata. */
  produtoId?: string;
  /** Texto do produto — serve de conferência contra o `produtoId`. */
  produto?: string;
  /**
   * Discriminadores da faixa/opção escolhida (tipo/franquia/avista/desconto
   * — mesma chave usada em `faixasComParcelas`/`gruposOpcoesResultado`) +
   * o texto de parcelas selecionado (`parcelas` abaixo). O servidor usa os
   * dois para localizar EXATAMENTE essa opção dentro de
   * `cotacoes.quiver_resultado_raw` e recalcular o prêmio ali — nunca a
   * partir do valor calculado no front (AGENTS.md regra 2).
   */
  opcao?: OpcaoIdentificador;
  /**
   * Prêmio numérico calculado no front — mantido só como CONFERÊNCIA (nunca
   * como fonte de verdade): o servidor recalcula `premio`/`parcelas_num`/
   * `valor_parcela` a partir do `quiver_resultado_raw`
   * (`calcularPremioTransmissao`) e é esse valor que vai para
   * `cotacao_transmissoes`.
   */
  premio?: number;
  dadosComplementares?: {
    rg: string;
    dataEmissaoRg: string;
    orgaoEmissorRg: string;
    cepResidencial: string;
    numeroEndereco: string;
    complementoEndereco?: string;
    email: string;
    mesmoEnderecoCorrespondencia: boolean;
    // Só preenchido de verdade quando `mesmoEnderecoCorrespondencia` é false
    // (schema em TransmissaoDadosComplementares.schema.ts). O mapeamento
    // desses campos no robô/portal da seguradora ainda está pendente — por
    // ora só repassamos os valores confirmados pelo vendedor.
    enderecoCorrespondencia: {
      cep: string;
      logradouro: string;
      numero: string;
      complemento?: string;
      bairro: string;
      cidade: string;
      uf: string;
    };
    renavam: string;
    corVeiculo: string;
    diaVencimentoDemaisParcelas: string;
    desejaReceberPropostaPorEmail: "Sim" | "Não";
    // Só na Porto: declarações do cliente (nunca assumidas pelo robô). Não
    // são persistidas — seguem direto no payload para o robô.
    rendaMensal?: string;
    ramoAtividade?: string;
    pessoaPoliticamenteExposta?: string;
    // Só na Porto: telefones FIXOS opcionais (a Porto recusa o celular que o portal copia
    // para os campos fixos). Vazio = o robô limpa o celular copiado.
    dddTelefoneResidencial?: string;
    telefoneResidencial?: string;
    dddTelefoneComercial?: string;
    telefoneComercial?: string;
    // Só na Tokio: vencimento da 1ª parcela / do boleto (dd/mm/aaaa).
    vencimentoPrimeiraParcela?: string;
    tipoLogradouro?: string;
    // Só na Allianz: "Veículo Alienado" (do cadastro do veículo, corrigível no passo).
    veiculoAlienado?: "Sim" | "Não";
    // Só na Mapfre: declarações do vendedor (sem padrão) e opções do kit/certificado.
    tipoDocumento?: string;
    kitApolicePorEmail?: "Sim" | "Não";
    certificadoEmNomeDe?: string;
    // Só na Yelum: CPF do vendedor (dado pessoal: nunca logado nem persistido).
    cpfVendedor?: string;
    // Só na HDI: UF da placa (sigla). Ocupação/faixa/PEP vão em ramoAtividade/rendaMensal/pessoaPoliticamenteExposta.
    ufPlaca?: string;
  };
  /**
   * Pagamento da Porto (débito em conta / cartão / pagador). DADOS SENSÍVEIS:
   * nunca persistir, nunca logar — seguem só no body do fetch ao robô (ver
   * `transmissao-pagamento.ts`).
   */
  pagamento?: PagamentoTransmissao;
};

/**
 * Dispara a TRANSMISSÃO (efetivação da venda) no robô Playwright.
 *
 * Espelha `enviarCotacaoQuiver`, com duas diferenças importantes:
 * 1. O endpoint `/transmissao` do robô EXIGE autenticação por headers
 *    (`x-client-key`/`x-client-secret`) — diferente de `/cotacao`, que não
 *    tem auth. Sem as env vars configuradas o robô devolve 401 (fail-closed).
 * 2. O robô localiza a cotação pelo NÚMERO DO PORTAL (ex.: "155010"), que é
 *    diferente do `numero` interno do CoteCerto. Esse número chega no webhook
 *    de cotação e fica em `cotacoes.quiver_resultado_raw.numeroCotacao`.
 *
 * Os dados do formulário de efetivação (RG, endereço, renavam…) são opcionais
 * no robô: o portal costuma trazê-los do cadastro do cliente. Enviamos o que
 * temos; se o portal exigir algo que falta, a transmissão falha com
 * `motivo: CAMPOS_PENDENTES` no webhook, listando exatamente o que pedir.
 */
export const transmitirPropostaQuiver = createServerFn({ method: "POST" })
  .inputValidator((data: TransmitirPropostaPayload) => {
    if (!data?.cotacaoId) throw new Error("cotacaoId obrigatório.");
    if (!data?.caller_token) throw new Error("Sem token.");
    if (!data?.seguradora) throw new Error("Selecione a seguradora do card.");
    if (!data?.formaPagamento) throw new Error("Selecione a forma de pagamento.");
    return data;
  })
  .handler(async ({ data }) => {
    const admin = getAdmin();
    const userId = await assertDonoCotacao(admin, data.caller_token, data.cotacaoId);

    const { data: perfil, error: perfilErr } = await admin
      .from("profiles")
      .select("pode_transmitir")
      .eq("id", userId)
      .maybeSingle();
    if (perfilErr) throw new Error(perfilErr.message);
    if (perfil && perfil.pode_transmitir === false) {
      throw new Error("Sua permissão de transmissão está desativada. Fale com a Matriz.");
    }

    const apiUrl = process.env.SELF_QUIVER_API_URL;
    if (!apiUrl) throw new Error("SELF_QUIVER_API_URL não configurada.");
    const clientKey = process.env.SELF_QUIVER_TRANSMISSAO_CLIENT_KEY;
    const clientSecret = process.env.SELF_QUIVER_TRANSMISSAO_CLIENT_SECRET;
    if (!clientKey || !clientSecret) {
      throw new Error(
        "SELF_QUIVER_TRANSMISSAO_CLIENT_KEY/SECRET não configuradas — o endpoint de transmissão exige autenticação.",
      );
    }

    const { data: cot, error: cotErr } = await admin
      .from("cotacoes")
      .select(
        "id,quiver_resultado_raw," +
          "segurado:cotacao_segurado(cpf_cnpj,nome,celular,cep,numero,complemento,email)," +
          "veiculo:cotacao_veiculo(renavam,cor,chassi_remarcado,alienado)",
      )
      .eq("id", data.cotacaoId)
      .maybeSingle();
    if (cotErr) throw new Error(cotErr.message);
    if (!cot) throw new Error("Cotação não encontrada.");

    // O select com joins vem tipado de forma imprecisa pelo supabase-js
    // (relações podem ser objeto ou array); normalizamos aqui.
    const cotacao = cot as unknown as {
      quiver_resultado_raw?: Record<string, unknown> | null;
      segurado?: Segurado | Segurado[] | null;
      veiculo?: VeiculoTransmissao | VeiculoTransmissao[] | null;
    };

    const raw = cotacao.quiver_resultado_raw;
    const numeroCotacao =
      raw && typeof raw.numeroCotacao === "string" ? raw.numeroCotacao : undefined;

    const segurado = Array.isArray(cotacao.segurado) ? cotacao.segurado[0] : cotacao.segurado;
    const veiculo = Array.isArray(cotacao.veiculo) ? cotacao.veiculo[0] : cotacao.veiculo;

    // Sem o número do portal o robô cai na busca por nome do cliente, que é
    // ambígua quando o mesmo cliente tem várias cotações — por isso avisamos.
    if (!numeroCotacao && !segurado?.nome) {
      throw new Error(
        "Cotação sem número do portal e sem nome do cliente — o robô não conseguiria localizá-la.",
      );
    }

    // Regra de bloqueio (servidor): e-mail e número são opcionais no cadastro,
    // mas obrigatórios para transmitir. Vale o digitado no passo 7; senão o
    // cadastro. Erro claro se faltar/inválido.
    const contatoRes = resolverContatoTransmissao(
      {
        email: data.dadosComplementares?.email,
        numero: data.dadosComplementares?.numeroEndereco,
      },
      { email: segurado?.email, numero: segurado?.numero },
    );
    if (!contatoRes.ok) throw new Error(contatoRes.erro);
    const contato = contatoRes.contato;
    const complRes = resolverComplementoTransmissao(
      data.dadosComplementares?.complementoEndereco,
      segurado?.complemento,
    );
    if (!complRes.ok) throw new Error(complRes.erro);
    // Regra de bloqueio (servidor): na Porto, renda/ramo/PEP são exigidos e
    // precisam ser opções reais do portal — o front valida, mas quem decide é
    // aqui (nunca confiar só no cliente).
    const erroPorto = erroDeclaracoesPorto(data.seguradora, data.dadosComplementares);
    if (erroPorto) throw new Error(erroPorto);
    // Tokio: renda, PEP, vencimento, telefone fixo (opcional) e o `produto` (conferido na Confirmação por igualdade).
    const erroTokio = erroDadosTokio(data.seguradora, data.produto, data.dadosComplementares);
    if (erroTokio) throw new Error(erroTokio);

    // Allianz: faixa de renda, ramo, veículo alienado e, no parcelado, o dia de vencimento das demais parcelas.
    const erroAllianz = erroDadosAllianz(data.seguradora, data.dadosComplementares, data.parcelas);
    if (erroAllianz) throw new Error(erroAllianz);

    // Mapfre: tipo de documento, emissão, órgão, ramo e renda (sem padrão) e, no débito, conta + aceite do titular.
    const erroMapfre = erroDadosMapfre(
      data.seguradora,
      data.dadosComplementares,
      data.formaPagamento,
    );
    if (erroMapfre) throw new Error(erroMapfre);
    const erroPagamentoDaMapfre = erroPagamentoMapfre(
      data.seguradora,
      data.formaPagamento,
      data.pagamento?.mapfre,
    );
    if (erroPagamentoDaMapfre) throw new Error(erroPagamentoDaMapfre);

    // Bradesco: ramo, renda e tipo de logradouro (sem padrão); forma "Cartão Bradesco Seguros" não suportada; pagamento válido.
    const erroBradesco = erroDadosBradesco(
      data.seguradora,
      data.formaPagamento,
      data.dadosComplementares,
    );
    if (erroBradesco) throw new Error(erroBradesco);
    const erroPagamentoDaBradesco = erroPagamentoBradesco(
      data.seguradora,
      data.formaPagamento,
      data.pagamento?.bradesco,
    );
    if (erroPagamentoDaBradesco) throw new Error(erroPagamentoDaBradesco);

    // Yelum: ramo, renda, tipo de logradouro e CPF do vendedor (sem padrão) e, no débito, conta com dígito + aceite do titular.
    const erroYelum = erroDadosYelum(data.seguradora, data.dadosComplementares);
    if (erroYelum) throw new Error(erroYelum);
    const erroPagamentoDaYelum = erroPagamentoYelum(
      data.seguradora,
      data.formaPagamento,
      data.pagamento?.yelum,
    );
    if (erroPagamentoDaYelum) throw new Error(erroPagamentoDaYelum);

    // HDI: ocupação, faixa salarial, PEP (Sim/Não), UF da placa e produtoId obrigatório (a Confirmação não exibe o produto).
    const erroHdi = erroDadosHdi(data.seguradora, data.dadosComplementares, data.produtoId);
    if (erroHdi) throw new Error(erroHdi);

    // Pagamento da Porto (débito/cartão/pagador): dados obrigatórios e válidos.
    // A mensagem nunca repete o valor recebido (dado financeiro/pessoal).
    const erroPagamento = erroPagamentoPorto(data.seguradora, data.formaPagamento, data.pagamento);
    if (erroPagamento) throw new Error(erroPagamento);
    const erroPagamentoDaTokio = erroPagamentoTokio(
      data.seguradora,
      data.formaPagamento,
      data.pagamento?.tokio,
    );
    if (erroPagamentoDaTokio) throw new Error(erroPagamentoDaTokio);

    const complementos = montarComplementosPayload(
      complRes.complemento,
      data.dadosComplementares?.mesmoEnderecoCorrespondencia,
      data.dadosComplementares?.enderecoCorrespondencia,
    );

    const soDigitos = (v?: string | null) => (v ?? "").replace(/\D/g, "");
    const celular = soDigitos(segurado?.celular);

    const payload = {
      numeroCotacao,
      nomeCliente: segurado?.nome ?? undefined,
      cotacaoId: data.cotacaoId,
      seguradora: data.seguradora,
      produtoId: data.produtoId,
      produto: data.produto,
      formaPagamento: data.formaPagamento,
      parcelas: data.parcelas,
      // `franquia` (da opção escolhida) e, só na Porto, as declarações do
      // cliente. Ver `camposPortoPayload`.
      ...camposPortoPayload(data.seguradora, data.opcao, data.dadosComplementares),
      ...camposTokioPayload(data.seguradora, data.dadosComplementares),
      ...camposAllianzPayload(data.seguradora, data.dadosComplementares, veiculo?.alienado),
      ...camposMapfrePayload(data.seguradora, data.dadosComplementares, data.formaPagamento),
      // Cartão da Mapfre não envia `cartao` (o robô recusa): só o débito leva conta + aceite.
      ...camposPagamentoMapfrePayload(data.seguradora, data.formaPagamento, data.pagamento?.mapfre),
      ...camposBradescoPayload(data.seguradora, data.dadosComplementares),
      // Bradesco: débito (conta + aceite), cartão e, só com "Sim", `creditoEmConta`.
      ...camposPagamentoBradescoPayload(
        data.seguradora,
        data.formaPagamento,
        data.pagamento?.bradesco,
      ),
      ...camposYelumPayload(data.seguradora, data.dadosComplementares, veiculo?.alienado),
      ...camposHdiPayload(data.seguradora, data.dadosComplementares),
      // Yelum: só o débito leva conta + aceite (sem `cartao`, sem `agenciaDv`).
      ...camposPagamentoYelumPayload(data.seguradora, data.formaPagamento, data.pagamento?.yelum),
      ...camposPagamentoPayload(data.seguradora, data.formaPagamento, data.pagamento),
      // Modo simulação (só se SELF_QUIVER_TRANSMISSAO_SIMULACAO=1): o robô preenche
      // tudo e para antes do Efetivar; nada é transmitido.
      ...campoSimulacao(process.env.SELF_QUIVER_TRANSMISSAO_SIMULACAO),
      // Campos do formulário de efetivação — priorizamos os dados confirmados
      // pelo vendedor e usamos o cadastro da cotação como fallback.
      rg: ehSeguradoraMapfre(data.seguradora)
        ? normalizarDocumentoMapfre(data.dadosComplementares?.rg)
        : data.dadosComplementares?.rg,
      dataEmissaoRg: data.dadosComplementares?.dataEmissaoRg,
      orgaoEmissorRg: data.dadosComplementares?.orgaoEmissorRg,
      renavam: data.dadosComplementares?.renavam || veiculo?.renavam || undefined,
      corVeiculo: data.dadosComplementares?.corVeiculo || veiculo?.cor || undefined,
      chassiRemarcado:
        veiculo?.chassi_remarcado === null || veiculo?.chassi_remarcado === undefined
          ? undefined
          : veiculo.chassi_remarcado
            ? "Sim"
            : "Não",
      cepResidencial: data.dadosComplementares?.cepResidencial || segurado?.cep || undefined,
      numeroEndereco: contato.numero,
      ...complementos,
      email: contato.email,
      dddCelular: celular.length >= 2 ? celular.slice(0, 2) : undefined,
      // Mapfre no cartão não tem o campo no portal: não envia um dia que sobrou no estado.
      diaVencimentoDemaisParcelas:
        ehSeguradoraMapfre(data.seguradora) &&
        !exigeDiaVencimentoMapfre(data.seguradora, data.formaPagamento)
          ? undefined
          : data.dadosComplementares?.diaVencimentoDemaisParcelas,
      desejaReceberPropostaPorEmail: data.dadosComplementares?.desejaReceberPropostaPorEmail,
      // Tokio (débito/cartão): titular, conta e dia de vencimento vêm do passo "Pagamento" (dado sensível,
      // não persistido). Vem DEPOIS do dia das dadosComplementares: na Tokio aquele campo não existe.
      ...camposPagamentoTokioPayload(data.seguradora, data.formaPagamento, data.pagamento?.tokio),
      // Endereço de correspondência — só preenchido quando o vendedor
      // desmarca "é o mesmo"; mapeamento no portal da seguradora pendente.
      mesmoEnderecoCorrespondencia: data.dadosComplementares?.mesmoEnderecoCorrespondencia,
      cepCorrespondencia: data.dadosComplementares?.mesmoEnderecoCorrespondencia
        ? undefined
        : data.dadosComplementares?.enderecoCorrespondencia?.cep,
      logradouroCorrespondencia: data.dadosComplementares?.mesmoEnderecoCorrespondencia
        ? undefined
        : data.dadosComplementares?.enderecoCorrespondencia?.logradouro,
      numeroCorrespondencia: data.dadosComplementares?.mesmoEnderecoCorrespondencia
        ? undefined
        : data.dadosComplementares?.enderecoCorrespondencia?.numero,
      bairroCorrespondencia: data.dadosComplementares?.mesmoEnderecoCorrespondencia
        ? undefined
        : data.dadosComplementares?.enderecoCorrespondencia?.bairro,
      cidadeCorrespondencia: data.dadosComplementares?.mesmoEnderecoCorrespondencia
        ? undefined
        : data.dadosComplementares?.enderecoCorrespondencia?.cidade,
      ufCorrespondencia: data.dadosComplementares?.mesmoEnderecoCorrespondencia
        ? undefined
        : data.dadosComplementares?.enderecoCorrespondencia?.uf,
    };

    // Modo simulação ligado: confirma ANTES de qualquer gravação que o robô em
    // produção suporta o recurso — um robô antigo ignora `simulacao: true` e
    // efetivaria a venda de verdade. Sem confirmação (ou sem resposta), recusa
    // e nada é enviado.
    if (payload.simulacao === true) {
      console.warn(
        "[transmitirPropostaQuiver] MODO SIMULAÇÃO ativo (SELF_QUIVER_TRANSMISSAO_SIMULACAO=1).",
      );
      let suporta = false;
      try {
        const h = await fetch(`${apiUrl}/health`, { signal: AbortSignal.timeout(8000) });
        suporta = h.ok && roboSuportaSimulacao(await h.json());
      } catch {
        suporta = false;
      }
      if (!suporta) {
        throw new Error(
          "Modo simulação ligado, mas o robô não confirmou que suporta a simulação (atualize o robô antes). Nada foi enviado.",
        );
      }
    }

    // Regra 2 do AGENTS.md (dinheiro roda no servidor): o `premio` do front é
    // só conferência — o valor que vale é recalculado aqui, a partir do
    // `quiver_resultado_raw` já persistido nesta cotação, localizando o
    // MESMO card/opção que o vendedor escolheu (seguradora + produtoId +
    // forma de pagamento + bundle da opção + texto de parcelas). Sem o
    // resultado bruto, ou sem localizar a opção com segurança, a transmissão
    // é recusada — nunca grava um valor adivinhado. Feito só agora (depois de
    // dono/`pode_transmitir`/config/número do portal) para preservar a ordem
    // e as mensagens de erro das verificações anteriores.
    const premioCalculado = calcularPremioTransmissao(raw, {
      seguradora: data.seguradora,
      produtoId: data.produtoId,
      produto: data.produto,
      formaPagamento: data.formaPagamento,
      parcelasEscolhidas: data.parcelas ?? "",
      opcao: data.opcao ?? {},
    });
    if (!premioCalculado.ok) {
      throw new Error(premioCalculado.erro);
    }

    // Grava de volta no cadastro do segurado o e-mail/número validados (só se
    // diferentes do atual), ANTES de chamar o robô. Best-effort deliberado:
    // a transmissão usa o valor digitado (já no payload), então falha aqui só
    // gera log e segue — não derruba nem duplica o envio (nada foi enviado
    // ainda e não há retry desta etapa).
    if (contato.gravarEmail || contato.gravarNumero || complRes.gravar) {
      const patch: { email?: string; numero?: string; complemento?: string } = {};
      if (contato.gravarEmail) patch.email = contato.email;
      if (contato.gravarNumero) patch.numero = contato.numero;
      if (complRes.gravar && complRes.complemento) patch.complemento = complRes.complemento;
      const { error: gravErr } = await admin
        .from("cotacao_segurado")
        .update(patch)
        .eq("cotacao_id", data.cotacaoId);
      if (gravErr) {
        console.error(
          "[transmitirPropostaQuiver] gravação de volta e-mail/número falhou:",
          gravErr.message,
        );
      }
    }

    // T.9: registra a tentativa ANTES de chamar o robô — é essa linha que o
    // front vai fazer polling (por `tentativaId`) até o webhook (Onda 2)
    // atualizar `status` para 'transmitida'/'falha'.
    const { data: tentativa, error: tentativaErr } = await admin
      .from("cotacao_transmissoes")
      .insert({
        cotacao_id: data.cotacaoId,
        seguradora: data.seguradora,
        produto_id: data.produtoId ?? null,
        produto: data.produto ?? null,
        forma_pagamento: data.formaPagamento,
        parcelas: data.parcelas ?? null,
        premio: premioCalculado.premio,
        parcelas_num: premioCalculado.parcelasNum,
        valor_parcela: premioCalculado.valorParcela,
        status: "enviada",
      })
      .select("id")
      .single();
    if (tentativaErr) throw new Error(tentativaErr.message);
    const tentativaId = tentativa.id as string;

    // Se o fetch abaixo falhar ou o robô recusar de cara (não-201), a
    // tentativa fica com status='enviada' pra sempre — decisão deliberada
    // (v1): o vendedor já recebe o erro na hora via exception/throw, então
    // não há necessidade prática de reconciliar essa linha órfã agora. Uma
    // limpeza/expiração de tentativas velhas pode ser feita depois se
    // incomodar em telas de histórico.
    let res: Response;
    try {
      res = await fetch(`${apiUrl}/transmissao`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-client-key": clientKey,
          "x-client-secret": clientSecret,
        },
        body: JSON.stringify({ ...payload, tentativaId }),
      });
    } catch {
      throw new Error("Não foi possível conectar à API de transmissão (Quiver).");
    }

    if (res.status !== 201) {
      let details: string[] = [];
      try {
        const body = (await res.json()) as {
          error?: { code?: string; message?: string; details?: string[] };
        };
        details = body.error?.details?.length
          ? body.error.details
          : body.error?.message
            ? [body.error.message]
            : [];
      } catch {
        /* resposta sem JSON — segue sem detalhes */
      }
      // Com dados de pagamento no payload, esconde qualquer sequência longa de
      // dígitos da mensagem (o robô não repete valores, mas não dependemos disso).
      const mensagem = details.join("; ");
      throw new Error(
        details.length
          ? `Transmissão rejeitada: ${data.pagamento ? ocultarNumerosLongos(mensagem) : mensagem}`
          : `Falha ao transmitir (HTTP ${res.status}).`,
      );
    }

    // Progresso inicial da tela "Transmitindo sua proposta" (best-effort).
    try {
      await admin.rpc("registrar_transmissao_etapa", {
        p_tentativa_id: tentativaId,
        p_etapa: "na_fila",
        p_seq: 0,
      });
    } catch {
      /* o progresso é informativo; não derruba a transmissão */
    }

    // O resultado real (transmitido: true/false, motivo, mensagem) chega
    // depois, de forma assíncrona, no webhook — este 201 significa apenas
    // que o robô aceitou a solicitação e começou a processar.
    return { ok: true, numeroCotacao, tentativaId };
  });

type ObterPayloadQuiverAtualPayload = { cotacaoId: string; caller_token: string };

/**
 * Ferramenta de análise do envio (V12.3.6 · `.seg-acoes` engrenagem) —
 * remonta, só para leitura, o payload que a Quiver receberia HOJE se a
 * cotação fosse (re)enviada agora. Reusa `montarPayloadQuiver` — mesma
 * função usada por `enviarCotacaoQuiver` — para não haver duas fontes de
 * verdade do formato do payload. Nada é persistido nem enviado ao robô;
 * é só uma leitura para o vendedor conferir o que sairia daqui.
 */
export const obterPayloadQuiverAtual = createServerFn({ method: "POST" })
  .inputValidator((data: ObterPayloadQuiverAtualPayload) => {
    if (!data?.cotacaoId) throw new Error("cotacaoId obrigatório.");
    if (!data?.caller_token) throw new Error("Sem token.");
    return data;
  })
  .handler(async ({ data }) => {
    const admin = getAdmin();
    await assertDonoCotacao(admin, data.caller_token, data.cotacaoId);

    const { data: cot, error: cotErr } = await admin
      .from("cotacoes")
      .select(
        "id," +
          "segurado:cotacao_segurado(*)," +
          "seguro:cotacao_seguro(*)," +
          "veiculo:cotacao_veiculo(*)," +
          "perfil:cotacao_perfil(*)," +
          "coberturas:cotacao_coberturas(*)",
      )
      .eq("id", data.cotacaoId)
      .maybeSingle();
    if (cotErr) throw new Error(cotErr.message);
    if (!cot) throw new Error("Cotação não encontrada.");

    const payload = montarPayloadQuiver(cot as unknown as CotacaoRow);
    return { payload };
  });
