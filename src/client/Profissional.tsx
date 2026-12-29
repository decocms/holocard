import { NEW_PIX, PixFields, type PixDraft, readPixDraft } from "./Caixinha";
import {
  type CardLink,
  cardLinkDetail,
  type CardLinkItem,
  LINK_KINDS,
  LINK_LABELS,
  type LinkKind,
  linkDetail,
  proManifest,
  readCardLinkUrl,
  readLink,
  readServices,
  ROLE_MAX,
  SERVICE_HEADINGS,
  SERVICE_ITEM_MAX,
  SERVICE_ITEMS_MAX,
  SERVICE_TITLE_MAX,
} from "@/core/profissional";

export interface ProDraft {
  name: string;
  role: string;
  about: string;
  links: Record<LinkKind, string>;
  /** Optional: the professional's own Pix, shown as a QR code. */
  pix: PixDraft;
  /** The list beside the card: a heading and one item per line. */
  services: Array<{ title: string; text: string }>;
}

export const NEW_PRO: ProDraft = {
  name: "",
  role: "",
  about: "",
  links: { whatsapp: "", telefone: "", instagram: "", site: "", email: "", endereco: "" },
  pix: NEW_PIX,
  services: SERVICE_HEADINGS.map((title) => ({ title, text: "" })),
};

const SERVICE_PLACEHOLDERS = [
  "Instalação\nConserto\nManutenção preventiva",
  "Marcas e modelos que você atende",
  "Bairros, cidades ou região",
];

const FIELDS: Record<LinkKind, { label: string; placeholder: string; type: string; autoComplete?: string }> = {
  whatsapp: { label: "WhatsApp", placeholder: "(11) 91234-5678", type: "tel", autoComplete: "tel" },
  telefone: { label: "Telefone para ligar", placeholder: "Se for outro número", type: "tel" },
  instagram: { label: "Instagram", placeholder: "@seunegocio", type: "text" },
  site: { label: "Site", placeholder: "seunegocio.com.br", type: "url" },
  email: { label: "E-mail", placeholder: "contato@seunegocio.com.br", type: "email", autoComplete: "email" },
  endereco: { label: "Endereço ou região", placeholder: "Rua, número, bairro e cidade", type: "text" },
};

/** The links that already read well, in the order of the card. */
const readLinks = (draft: ProDraft): CardLink[] =>
  LINK_KINDS.flatMap((kind) => {
    const value = readLink(kind, draft.links[kind]);
    return value ? [{ kind, value }] : [];
  });

/** The card beside the form, with stand-ins for what is still empty. */
export function proPreview(draft: ProDraft) {
  return proManifest({
    name: draft.name.trim() || "Seu nome",
    role: draft.role.trim() || "O que você faz",
    about: draft.about.trim() || "Conte em poucas palavras o que você faz e onde atende.",
    links: readLinks(draft),
  });
}

/** What POST /api/cards expects, or the first thing the person still has to fix. */
export function proFields(draft: ProDraft): Record<string, string> | string {
  if (!draft.name.trim()) return "Escreva o seu nome ou o do seu negócio.";
  if (!draft.role.trim()) return "Escreva o que você faz.";
  if (!draft.about.trim()) return "Escreva sobre o seu trabalho.";
  const wrong = LINK_KINDS.find((kind) => draft.links[kind].trim() && !readLink(kind, draft.links[kind]));
  if (wrong) return `Confira o campo ${FIELDS[wrong].label}.`;
  const links = readLinks(draft);
  if (!links.length) return "Preencha pelo menos um contato, como o WhatsApp.";
  const services = readServices(draft.services);
  if (typeof services === "string") return services;
  const pix = draft.pix.typed.trim() ? readPixDraft(draft.pix) : null;
  if (typeof pix === "string") return pix;
  return {
    theme: "profissional",
    name: draft.name.trim(),
    role: draft.role.trim(),
    about: draft.about.trim(),
    ...Object.fromEntries(links.map(({ kind, value }) => [kind, value])),
    ...(pix && { pixKey: pix.key, pixKind: pix.kind, pixName: draft.pix.name.trim() }),
    ...Object.fromEntries(
      draft.services.flatMap(({ title, text }, index) => [
        [`serviceTitle${index}`, title],
        [`serviceItems${index}`, text],
      ]),
    ),
  };
}

/** Under the preview: the buttons the page will have. */
export function ProLinksPreview({ draft, cardLinks = [] }: { draft: ProDraft; cardLinks?: CardLinkItem[] }) {
  const links = readLinks(draft);
  // The extra links that already read well.
  const extra = cardLinks.flatMap(({ label, url }) => {
    const href = label.trim() ? readCardLinkUrl(url) : null;
    return href ? [{ label: label.trim(), detail: cardLinkDetail(href) }] : [];
  });
  const services = readServices(draft.services);
  if (!links.length) return <p>Embaixo do cartão vão os botões dos contatos que você preencher.</p>;
  return (
    <ul className="pro-preview" aria-label="Botões embaixo do cartão">
      {links.map((link) => (
        <li key={link.kind}>
          <strong>{LINK_LABELS[link.kind]}</strong> {linkDetail(link)}
        </li>
      ))}
      {extra.map(({ label, detail }, index) => (
        <li key={`link-${index}`}>
          <strong>{label}</strong> {detail}
        </li>
      ))}
      {typeof services !== "string"
        ? services.map(({ title, items }) => (
            <li key={title}>
              <strong>{title}</strong> {items.length} {items.length === 1 ? "item" : "itens"}
            </li>
          ))
        : null}
      {draft.pix.typed.trim() && typeof readPixDraft(draft.pix) !== "string" ? (
        <li>
          <strong>Pix</strong> QR code e botão “Copiar Pix copia e cola”
        </li>
      ) : null}
    </ul>
  );
}

export function ProFields({ draft, onChange }: { draft: ProDraft; onChange: (draft: ProDraft) => void }) {
  return (
    <>
      <label className="field">
        <span>Seu nome ou o do seu negócio</span>
        <input
          value={draft.name}
          maxLength={60}
          autoComplete="name"
          placeholder="Ex.: Jorge Eletricista"
          onChange={(event) => onChange({ ...draft, name: event.target.value })}
        />
      </label>
      <label className="field">
        <span>O que você faz</span>
        <input
          value={draft.role}
          maxLength={ROLE_MAX}
          placeholder="Ex.: Instalações elétricas"
          onChange={(event) => onChange({ ...draft, role: event.target.value })}
        />
      </label>
      <label className="field">
        <span>Sobre o seu trabalho</span>
        <textarea
          value={draft.about}
          maxLength={320}
          rows={3}
          placeholder="Ex.: Instalação, conserto e manutenção. Atendo a Zona Sul com hora marcada."
          onChange={(event) => onChange({ ...draft, about: event.target.value })}
        />
      </label>
      <fieldset className="pro-fields">
        <legend>Contatos (preencha só os que quiser)</legend>
        {LINK_KINDS.map((kind) => {
          const typed = draft.links[kind];
          const wrong = typed.trim() !== "" && !readLink(kind, typed);
          return (
            <label key={kind} className="field">
              <span>{FIELDS[kind].label}</span>
              <input
                value={typed}
                type={FIELDS[kind].type}
                inputMode={FIELDS[kind].type === "tel" ? "tel" : undefined}
                maxLength={kind === "site" ? 200 : 120}
                autoComplete={FIELDS[kind].autoComplete ?? "off"}
                autoCapitalize={kind === "endereco" ? undefined : "none"}
                spellCheck={kind === "endereco"}
                placeholder={FIELDS[kind].placeholder}
                aria-invalid={wrong || undefined}
                aria-describedby={wrong ? `${kind}-help` : undefined}
                onChange={(event) => onChange({ ...draft, links: { ...draft.links, [kind]: event.target.value } })}
              />
              {wrong ? <small id={`${kind}-help`}>Ainda não parece certo. Confira.</small> : null}
            </label>
          );
        })}
        <p className="pro-note">
          <strong>Quem tiver o link vê esses contatos.</strong> Ponha só o que você já divulga para clientes.
        </p>
      </fieldset>
      <fieldset className="pro-fields">
        <legend>Serviços e atendimento (opcional)</legend>
        <p className="pro-note">Uma linha para cada item. No computador, a lista fica ao lado do cartão.</p>
        {draft.services.map((group, index) => {
          const setGroup = (next: Partial<typeof group>) =>
            onChange({
              ...draft,
              services: draft.services.map((other, at) => (at === index ? { ...other, ...next } : other)),
            });
          return (
            <div key={SERVICE_HEADINGS[index] ?? index} className="pro-service">
              <label className="field">
                <span>Título da lista</span>
                <input
                  value={group.title}
                  maxLength={SERVICE_TITLE_MAX}
                  onChange={(event) => setGroup({ title: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Itens de “{group.title.trim() || "lista"}”</span>
                <textarea
                  value={group.text}
                  rows={4}
                  maxLength={SERVICE_ITEMS_MAX * (SERVICE_ITEM_MAX + 1)}
                  placeholder={SERVICE_PLACEHOLDERS[index]}
                  onChange={(event) => setGroup({ text: event.target.value })}
                />
              </label>
            </div>
          );
        })}
      </fieldset>
      <fieldset className="pro-fields">
        <legend>Pix para receber dos clientes (opcional)</legend>
        <p className="pro-note">O cartão mostra um QR code e o botão “Copiar Pix copia e cola”, sem valor: o cliente escolhe. Se não preencher o nome, vai o nome do cartão.</p>
        <PixFields draft={draft.pix} onChange={(pix) => onChange({ ...draft, pix })} />
      </fieldset>
    </>
  );
}
