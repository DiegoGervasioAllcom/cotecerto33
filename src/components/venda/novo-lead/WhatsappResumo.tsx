import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useOrigemMovida } from "@/components/venda/novo-lead/hooks/useOrigemMovida";
import type { Form } from "@/components/venda/novo-lead/types";
import { useAuth } from "@/lib/auth";
import { normalizarTelefoneWhatsapp } from "@/lib/cotacao-envio";
import {
  extrairOrigemMovida,
  linkWhatsappComEmoji,
  montarMensagemApresentacao,
  montarMensagemQuestionario,
  type TipoMensagemWhatsapp,
} from "@/lib/mensagem-whatsapp-cotacao";

const TITULOS: Record<TipoMensagemWhatsapp, string> = {
  apresentacao: "Apresentação",
  questionario: "Questionário",
};

type Props = { f: Form; cotacaoId: string | null };

/** Botões de WhatsApp do resumo; cada um abre a prévia editável da mensagem. */
export function WhatsappResumo({ f, cotacaoId }: Props) {
  const [tipo, setTipo] = useState<TipoMensagemWhatsapp | null>(null);
  return (
    <div>
      <div className="muted small" style={{ marginBottom: 6 }}>
        WhatsApp
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        {(["apresentacao", "questionario"] as const).map((t) => (
          <button
            key={t}
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ flex: 1, justifyContent: "center" }}
            onClick={() => setTipo(t)}
          >
            <svg width="13" height="13">
              <use href="#i-message" />
            </svg>{" "}
            {TITULOS[t]}
          </button>
        ))}
      </div>
      {tipo && (
        <PreviaMensagem
          key={tipo}
          tipo={tipo}
          f={f}
          cotacaoId={cotacaoId}
          onClose={() => setTipo(null)}
        />
      )}
    </div>
  );
}

function PreviaMensagem({
  tipo,
  f,
  cotacaoId,
  onClose,
}: Props & { tipo: TipoMensagemWhatsapp; onClose: () => void }) {
  const { profile } = useAuth();
  const apresentacao = tipo === "apresentacao";
  const origem = useOrigemMovida(cotacaoId);
  // null = ainda não editado: segue o texto padrão com os dados do lead.
  const [editado, setEditado] = useState<string | null>(null);

  const padrao = apresentacao
    ? montarMensagemApresentacao({
        cliente: f.nome,
        usuario: profile?.nome ?? "",
        origem: origem.data ?? extrairOrigemMovida(null),
      })
    : montarMensagemQuestionario({ ...f, email: f.email || (origem.data?.email ?? "") });
  const mensagem = editado ?? padrao;
  const carregando = origem.isLoading;
  const pronta = !carregando && mensagem.trim() !== "";

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-testid="whatsapp-previa-dialog">
        <DialogHeader>
          <DialogTitle>WhatsApp · {TITULOS[tipo]}</DialogTitle>
          <DialogDescription>
            Confira a mensagem antes de abrir o WhatsApp. Se precisar, ajuste o texto aqui.
          </DialogDescription>
        </DialogHeader>
        {carregando ? (
          <div className="muted">Carregando dados do lead…</div>
        ) : (
          <textarea
            className="input"
            aria-label="Prévia da mensagem"
            value={mensagem}
            onChange={(e) => setEditado(e.target.value)}
            style={{ width: "100%", height: "50vh", resize: "vertical", lineHeight: 1.5 }}
          />
        )}
        {origem.isError && (
          <div className="small" style={{ color: "#dc2626" }}>
            Não foi possível buscar os dados do lead. Complete o texto, se necessário.
          </div>
        )}
        {!normalizarTelefoneWhatsapp(f.celular) && (
          <div className="muted small">
            Sem celular válido no cadastro: o WhatsApp vai pedir para escolher o contato.
          </div>
        )}
        <DialogFooter>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-yellow"
            disabled={!pronta}
            onClick={() => {
              window.open(
                linkWhatsappComEmoji(f.celular, mensagem),
                "_blank",
                "noopener,noreferrer",
              );
              onClose();
            }}
          >
            Abrir no WhatsApp
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
