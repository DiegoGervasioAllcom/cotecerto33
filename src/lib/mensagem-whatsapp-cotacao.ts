// Mensagens de WhatsApp do "Resumo da cotação" (apresentação e questionário).
import { normalizarTelefoneWhatsapp } from "@/lib/cotacao-envio";

export type TipoMensagemWhatsapp = "apresentacao" | "questionario";

export type OrigemMovida = { loja: string; vendedor: string; email: string };

export type DadosQuestionario = {
  nome: string;
  cpf: string;
  estadoCivil: string;
  cep: string;
  placa: string;
  email: string;
};

/** Textos que o importador da ViaNuvem grava quando o dado não veio. */
const SEM_NOME = "nome nao informado";
const SEM_VENDEDOR = "vianuvem (importacao automatica)";

function semPlaceholder(valor: string, placeholder: string): string {
  const v = valor.trim();
  return v.toLowerCase() === placeholder ? "" : v;
}

/** Loja, vendedor da Movida e e-mail do cliente, gravados em `leads.dados` pela ingestão externa. */
export function extrairOrigemMovida(dados: unknown): OrigemMovida {
  const d = (dados && typeof dados === "object" ? dados : {}) as Record<string, unknown>;
  const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  return {
    loja: texto(d.loja),
    vendedor: semPlaceholder(texto(d.vendedor_nome), SEM_VENDEDOR),
    email: texto(d.email),
  };
}

/** Sem loja e/ou vendedor no lead, a frase omite o que falta (ou some inteira). */
function fraseAtendimento({
  loja,
  vendedor,
}: Pick<OrigemMovida, "loja" | "vendedor">): string | null {
  if (loja && vendedor) return `Você foi atendida na loja ${loja} !! Pelo Vendedor ${vendedor}`;
  if (loja) return `Você foi atendida na loja ${loja} !!`;
  if (vendedor) return `Você foi atendida pelo Vendedor ${vendedor}`;
  return null;
}

export function montarMensagemApresentacao(params: {
  cliente: string;
  usuario: string;
  origem: OrigemMovida;
}): string {
  const cliente = semPlaceholder(params.cliente, SEM_NOME);
  return [
    `Olá${cliente ? ` ${cliente}` : ""}, tudo bem ? ⭐`,
    `Me chamo ${params.usuario.trim()}🧔🏻, Sou Representante oficial da MOVIDA`,
    "SEGURO AUTO. 🚩",
    fraseAtendimento(params.origem),
    "Meus Parabéns pela conquista do seu carro novo !!!🥳🎉!!!",
    "E PARA CELEBRARMOS ESSA CONQUISTA, A MOVIDA E A CORRETORA SUPPER CERTO SE UNIRAM PARA TE PRESENTEAR COM UMA PROMOÇÃO IMPERDIVEL !!",
    "NA CONTRATAÇÃO DE UM SEGURO SUSEP, VOCE GANHA UM DESCONTO ESPECIAL !!! Por tempo Limitado !",
    "Trabalhamos com as melhores seguradoras do mercado.\n(Porto seguro, Azul, Suhai, Ituran, Pier, HDI, Allianz, Yelum, Liberty seguros, Aliro Seguro, Tokio Marine, Bradesco entre outras)",
    "Bora fazer sua cotação ?",
    "Nosso site www.suppercerto.com.br - Registro SUSEP sob o número 212120961.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** O que já se sabe vai preenchido; o resto fica em branco para o cliente responder. */
export function montarMensagemQuestionario(d: DadosQuestionario): string {
  const linha = (rotulo: string, valor = "") => `${rotulo} ${valor.trim()}`.trimEnd();
  return [
    "Vou precisar de mais algumas informações para a Cotação !",
    "",
    linha("Nome completo:", semPlaceholder(d.nome, SEM_NOME)),
    linha("CPF:", d.cpf),
    linha("Estado Civil:", d.estadoCivil),
    linha("CEP:", d.cep),
    linha("Placa do Veiculo:", d.placa),
    linha("E-mail:", d.email),
    // O lead não traz estas duas: sempre perguntadas.
    linha("Particular ou aplicativo?:"),
    linha("Possui garagem com Portão?:"),
  ].join("\n");
}

/**
 * Vai direto a `api.whatsapp.com`: o redirect do `wa.me` corrompe emojis
 * (chegam como "�"). Sem telefone válido, abre o seletor de contato.
 */
export function linkWhatsappComEmoji(tel: string | null | undefined, mensagem: string): string {
  const num = normalizarTelefoneWhatsapp(tel);
  const texto = encodeURIComponent(mensagem);
  return `https://api.whatsapp.com/send?${num ? `phone=${num}&` : ""}text=${texto}`;
}
