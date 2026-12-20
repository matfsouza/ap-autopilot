import { Check } from "lucide-react";
import { FieldBox } from "@/components/field-box";
import { Stamp } from "@/components/stamp";

const CHECKS = [
  "CNPJ ativo e igual ao do cadastro",
  "Beneficiário do boleto é o próprio fornecedor",
  "Pedido PC-2291 e recebimento conferem",
  "Nenhuma nota igual nos últimos 90 dias",
  "Valor dentro da regra de aprovação automática",
];

export function LoginShowcase() {
  return (
    <aside
      aria-hidden
      className="relative hidden overflow-hidden border-l border-rule bg-rail lg:flex lg:items-center lg:justify-center"
    >
      <div className="showcase-sheet relative w-[26rem] rounded-lg border border-rule bg-sheet shadow-float">
        <div className="flex items-center justify-between border-b border-rule px-4 py-3">
          <span className="text-xs font-semibold tracking-[0.06em] text-ink-3 uppercase">
            DANFE · NF-e
          </span>
          <span className="font-mono text-xs text-ink-3">Série 1</span>
        </div>
        <div className="grid grid-cols-3 border-b border-rule">
          <FieldBox label="Emitente" className="col-span-2 border-r">
            Metalúrgica Vale do Iguaçu
          </FieldBox>
          <FieldBox label="Número" mono>
            000.184.233
          </FieldBox>
        </div>
        <div className="grid grid-cols-3 border-b border-rule">
          <FieldBox label="CNPJ" mono className="col-span-2 border-r">
            11.222.333/0001-81
          </FieldBox>
          <FieldBox label="Vencimento" mono>
            05/01/2027
          </FieldBox>
        </div>
        <div className="grid grid-cols-3">
          <FieldBox label="Pedido" mono className="border-r">
            PC-2291
          </FieldBox>
          <FieldBox label="Valor total" className="col-span-2">
            <span className="tnum text-base font-semibold">R$ 18.420,00</span>
          </FieldBox>
        </div>

        <ul className="space-y-2 border-t border-rule px-4 py-4">
          {CHECKS.map((check, index) => (
            <li
              key={check}
              className="showcase-check flex items-center gap-2.5 text-[0.8125rem] text-ink-2"
              style={{ animationDelay: `${500 + index * 140}ms` }}
            >
              <span className="grid size-4 place-items-center rounded-full bg-ok-wash text-ok">
                <Check size={11} strokeWidth={3} />
              </span>
              {check}
            </li>
          ))}
        </ul>

        <div className="flex items-center justify-between border-t border-rule px-4 py-4">
          <p className="text-xs text-ink-3">
            Lida do XML e conferida em <span className="tnum text-ink-2">0,8 s</span>
          </p>
          <span style={{ ["--stamp-delay" as string]: "1300ms" }}>
            <Stamp label="Aprovada" detail="automaticamente" tone="ok" />
          </span>
        </div>
      </div>
    </aside>
  );
}
