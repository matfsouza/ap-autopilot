import { CHECK_CODES } from "@ap/domain/check-result";
import { UploadArt } from "@/components/brand/art";
import { AuditIcon, CoinsIcon, InboxIcon } from "@/components/brand/icons";
import { FieldBox } from "@/components/field-box";
import { Check } from "@/components/icons";
import { Stamp } from "@/components/stamp";
import { CHECK_LABEL } from "@/lib/checks";

const STEPS = [
  {
    icon: InboxIcon,
    title: "Chega a nota",
    text: "XML, PDF ou foto do boleto, por e-mail ou upload. Os campos são lidos sozinhos.",
  },
  {
    icon: AuditIcon,
    title: `${CHECK_CODES.length} checagens`,
    text: "CNPJ, boleto, pedido, recebimento, duplicidade e conta bancária, em segundos.",
  },
  {
    icon: CoinsIcon,
    title: "Aprova e paga",
    text: "Até R$ 5.000,00 segue direto. Acima disso, vai para quem tem alçada.",
  },
];

const STAGGER_MS = 70;
const FIRST_CHECK_MS = 420;

/** The right half of the login: what the product does, and a note going through it. */
export function LoginShowcase() {
  const stampDelay = FIRST_CHECK_MS + CHECK_CODES.length * STAGGER_MS + 120;
  return (
    <aside
      aria-labelledby="showcase-title"
      className="relative hidden overflow-hidden border-l border-rule bg-rail lg:block"
    >
      <div className="mx-auto flex min-h-full max-w-[46rem] flex-col justify-center gap-10 px-10 py-12 xl:px-14">
        <div className="flex items-center gap-6">
          <UploadArt className="size-32 shrink-0 xl:size-36" />
          <div className="min-w-0">
            <h2 id="showcase-title" className="font-serif text-2xl font-semibold text-balance">
              Da nota ao pagamento, sem digitar nada
            </h2>
            <p className="mt-1.5 max-w-[46ch] text-ink-2">
              O time financeiro só olha o que precisa de alguém. O resto passa sozinho, com registro
              de cada passo.
            </p>
          </div>
        </div>

        <ol className="grid grid-cols-3 gap-5">
          {STEPS.map(({ icon: Icon, title, text }, index) => (
            <li key={title} className="min-w-0">
              <div className="flex items-center gap-2 text-ink">
                <span className="grid size-8 place-items-center rounded-md bg-sheet shadow-[0_0_0_1px_var(--rule)]">
                  <Icon size={18} aria-hidden />
                </span>
                <span className="sr-only">Passo {index + 1}:</span>
                <h3 className="font-medium">{title}</h3>
              </div>
              <p className="mt-2 text-[0.8125rem] text-ink-2">{text}</p>
            </li>
          ))}
        </ol>

        <div
          aria-hidden
          className="showcase-sheet rounded-lg border border-rule bg-sheet shadow-float"
        >
          <div className="flex items-center justify-between border-b border-rule px-4 py-2.5">
            <span className="text-xs font-semibold tracking-[0.06em] text-ink-3 uppercase">
              DANFE · NF-e
            </span>
            <span className="font-mono text-xs text-ink-3">Série 1</span>
          </div>
          <div className="grid grid-cols-4 border-b border-rule">
            <FieldBox label="Emitente" className="col-span-2 border-r">
              Metalúrgica Vale do Iguaçu
            </FieldBox>
            <FieldBox label="CNPJ" mono className="border-r">
              11.222.333/0001-81
            </FieldBox>
            <FieldBox label="Número" mono>
              000.184.233
            </FieldBox>
          </div>
          <div className="grid grid-cols-4 border-b border-rule">
            <FieldBox label="Pedido" mono className="border-r">
              PC-2291
            </FieldBox>
            <FieldBox label="Vencimento" mono className="border-r">
              05/01/2027
            </FieldBox>
            <FieldBox label="Valor total" className="col-span-2">
              <span className="tnum text-base font-semibold">R$ 4.380,00</span>
            </FieldBox>
          </div>

          <ul className="grid grid-cols-2 gap-x-6 gap-y-1.5 px-4 py-4">
            {CHECK_CODES.map((code, index) => (
              <li
                key={code}
                className="showcase-check flex min-w-0 items-center gap-2 text-[0.8125rem] text-ink-2"
                style={{ animationDelay: `${FIRST_CHECK_MS + index * STAGGER_MS}ms` }}
              >
                <span className="grid size-4 shrink-0 place-items-center rounded-full bg-tag-mint text-tag-mint-fg">
                  <Check size={10} />
                </span>
                <span className="truncate">{CHECK_LABEL[code]}</span>
              </li>
            ))}
          </ul>

          <div className="flex items-center justify-between border-t border-rule px-4 py-3">
            <p className="text-xs text-ink-3">
              Lida do XML e conferida em <span className="tnum text-ink-2">0,8 s</span>
            </p>
            <span style={{ ["--ink-delay" as string]: `${stampDelay}ms` }}>
              <Stamp label="Aprovada" detail="automaticamente" tone="ok" />
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
}
