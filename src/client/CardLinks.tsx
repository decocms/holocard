// The links under a card, as rows to fill: name, icon and address. Read (and maybe refused) only
// when the card is published or saved, by readCardLinks.
import {
  CARD_LINK_ICON_LABELS,
  CARD_LINK_ICONS,
  CARD_LINK_LABEL_MAX,
  CARD_LINKS_MAX,
  type CardLinkItem,
} from "@/core/profissional";

export function CardLinksEditor({ links, onChange }: { links: CardLinkItem[]; onChange: (links: CardLinkItem[]) => void }) {
  const change = (index: number, patch: Partial<CardLinkItem>) =>
    onChange(links.map((item, at) => (at === index ? { ...item, ...patch } : item)));
  return (
    <>
      {links.map((link, index) => (
        <div key={index} className="card-link-row">
          <input
            aria-label={`Nome do link ${index + 1}`}
            placeholder="Ex.: Meu portfólio"
            maxLength={CARD_LINK_LABEL_MAX}
            value={link.label}
            onChange={(event) => change(index, { label: event.target.value })}
          />
          <select
            aria-label={`Ícone do link ${index + 1}`}
            value={link.icon}
            onChange={(event) => change(index, { icon: event.target.value as CardLinkItem["icon"] })}
          >
            {CARD_LINK_ICONS.map((icon) => (
              <option key={icon} value={icon}>
                {CARD_LINK_ICON_LABELS[icon]}
              </option>
            ))}
          </select>
          <input
            className="card-link-url"
            aria-label={`Endereço do link ${index + 1}`}
            placeholder="https://…"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={200}
            value={link.url}
            onChange={(event) => change(index, { url: event.target.value })}
          />
          <button className="card-link-remove" type="button" onClick={() => onChange(links.filter((_, at) => at !== index))}>
            Remover
          </button>
        </div>
      ))}
      {links.length < CARD_LINKS_MAX ? (
        <button className="card-link-add" type="button" onClick={() => onChange([...links, { label: "", icon: "link", url: "" }])}>
          Adicionar link
        </button>
      ) : null}
    </>
  );
}
