import { describe, expect, it } from "vitest";
import {
  extrairOrigemMovida,
  linkWhatsappComEmoji,
  montarMensagemApresentacao,
  montarMensagemQuestionario,
} from "@/lib/mensagem-whatsapp-cotacao";

const base = { cliente: "Maria", usuario: "João" };

describe("mensagem de apresentação", () => {
  it("preenche cliente, usuário, loja e vendedor da Movida", () => {
    const origem = extrairOrigemMovida({ loja: " Loja Centro ", vendedor_nome: "Carlos" });
    const m = montarMensagemApresentacao({ ...base, origem });
    expect(m).toContain("Olá Maria, tudo bem ? ⭐");
    expect(m).toContain("Me chamo João🧔🏻");
    expect(m).toContain("na loja Loja Centro !! Pelo Vendedor Carlos");
  });

  it("sem loja/vendedor no lead, omite a frase em vez de deixar buraco", () => {
    for (const dados of [null, {}, { loja: 3, vendedor_nome: " " }]) {
      const m = montarMensagemApresentacao({ ...base, origem: extrairOrigemMovida(dados) });
      expect(m).not.toContain("atendida");
      expect(m).not.toContain("\n\n\n");
    }
  });

  it("com só um dos dois, cita apenas o que existe", () => {
    const so = (o: object) =>
      montarMensagemApresentacao({ ...base, origem: extrairOrigemMovida(o) });
    expect(so({ loja: "Centro" })).not.toContain("Vendedor");
    expect(so({ vendedor_nome: "Carlos" })).toContain("atendida pelo Vendedor Carlos");
  });
});

it("questionário preenche o que existe e deixa o resto em branco", () => {
  const m = montarMensagemQuestionario({
    nome: "Maria Silva",
    cpf: "",
    estadoCivil: "",
    cep: "",
    placa: "ABC1D23",
    email: "",
  });
  expect(m.split("\n")).toEqual([
    "Vou precisar de mais algumas informações para a Cotação !",
    "",
    "Nome completo: Maria Silva",
    "CPF:",
    "Estado Civil:",
    "CEP:",
    "Placa do Veiculo: ABC1D23",
    "E-mail:",
    "Particular ou aplicativo?:",
    "Possui garagem com Portão?:",
  ]);
});

it("link preserva emojis e omite telefone inválido", () => {
  const url = new URL(linkWhatsappComEmoji("(11) 98888-7777", "oi ⭐🧔🏻\n&"));
  expect(url.host).toBe("api.whatsapp.com");
  expect(url.searchParams.get("phone")).toBe("5511988887777");
  expect(url.searchParams.get("text")).toBe("oi ⭐🧔🏻\n&");
  expect(linkWhatsappComEmoji("", "oi")).toBe("https://api.whatsapp.com/send?text=oi");
});

it("textos automáticos do importador ViaNuvem não vão para o cliente", () => {
  const origem = extrairOrigemMovida({
    loja: "Centro",
    vendedor_nome: "ViaNuvem (importacao automatica)",
  });
  const m = montarMensagemApresentacao({ cliente: "Nome nao informado", usuario: "João", origem });
  expect(m).toContain("Olá, tudo bem ?");
  expect(m).toContain("na loja Centro !!");
  expect(m).not.toContain("ViaNuvem");
  const q = montarMensagemQuestionario({
    nome: "Nome nao informado",
    cpf: "",
    estadoCivil: "",
    cep: "",
    placa: "",
    email: "",
  });
  expect(q).toContain("Nome completo:\n");
});
