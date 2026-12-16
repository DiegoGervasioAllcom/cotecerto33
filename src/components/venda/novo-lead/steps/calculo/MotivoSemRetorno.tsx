// Mensagem do portal para quem não voltou preço. O texto é longo e alargava a
// tabela comparativa; aqui fica atrás de um botão e quebra linha num popover.
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Divide a mensagem em itens quando o portal junta várias com " · ". */
function partesMotivo(motivo: string): string[] {
  return motivo
    .split(" · ")
    .map((parte) => parte.trim())
    .filter(Boolean);
}

export function MotivoSemRetorno({ motivo, seguradora }: { motivo: string; seguradora?: string }) {
  const partes = partesMotivo(motivo);
  if (partes.length === 0) return null;
  const rotulo = seguradora
    ? `Ver mensagem de sem retorno de ${seguradora}`
    : "Ver mensagem de sem retorno";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="btn-link small" aria-label={rotulo}>
          Ver mensagem
        </button>
      </PopoverTrigger>
      <PopoverContent className="small max-h-64 w-80 max-w-[90vw] overflow-y-auto break-words">
        {partes.length === 1 ? (
          <p>{partes[0]}</p>
        ) : (
          <ul className="list-disc space-y-1 pl-4">
            {partes.map((parte, i) => (
              <li key={i}>{parte}</li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
