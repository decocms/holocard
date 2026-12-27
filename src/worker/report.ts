import { azulejoColors, FONT_STACK, fontFaces } from "@/core/azulejo";
import { escapeHtml } from "@/core/card";
import type { PublicCard } from "@/core/types";
import { sha256 } from "./auth";
import { HttpError } from "./cards";
import { clientAddress, consumeLimit } from "./limits";

/** Where reports land: the owner reads them in the rooms view or with room_read. */
export const REPORT_ROOM = "denuncias";

// A closed list on purpose: rooms are read by agents, so no visitor writes free text there.
const REASONS: Record<string, string> = {
  foto: "A foto é minha ou da minha família e não autorizei",
  crianca: "Expõe uma criança ou adolescente",
  improprio: "Tem nudez, violência ou ódio",
  ofensa: "Ofende, ameaça ou expõe alguém",
  golpe: "Parece golpe ou propaganda",
};
/** A caixinha asks for money, so the first doubt is who is asking. */
const CAIXINHA_REASONS: Record<string, string> = {
  falso: "Não é essa pessoa, ou o Pix é de outra pessoa",
  ...REASONS,
};
const reasonsFor = (card: PublicCard) => (card.manifest.pix || card.manifest.proPix ? CAIXINHA_REASONS : REASONS);

export async function recordReport(
  env: Env,
  request: Request,
  card: PublicCard,
  reason: unknown,
): Promise<void> {
  const reasons = reasonsFor(card);
  const label = typeof reason === "string" && Object.hasOwn(reasons, reason) ? reasons[reason] : null;
  if (!label) throw new HttpError(400, "Escolha um motivo.");
  const key = await sha256(
    `${env.RATE_LIMIT_SALT ?? "holocard-local"}:report:${clientAddress(request)}`,
  );
  if (!(await consumeLimit(env, key, 10))) {
    throw new HttpError(429, "Você já enviou muitas denúncias hoje. Tente de novo amanhã.");
  }
  // Not track(): that one swallows errors, and a lost report must not look sent.
  await env.DB.prepare(
    "INSERT INTO messages (id, room, author, content, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(
      crypto.randomUUID(),
      REPORT_ROOM,
      "site",
      `Denúncia: ${label}.\nCartão: ${card.url}\nid: ${card.id}`,
      Date.now(),
    )
    .run();
}

export function reportPage(card: PublicCard, state: { sent?: boolean; error?: string } = {}): string {
  const body = state.sent
    ? `<h1>Denúncia recebida.</h1>
  <p>Quem cuida do site vai olhar o cartão e apagar se for o caso. Você não precisa fazer mais nada.</p>
  ${card.manifest.pix || card.manifest.proPix ? "<p>Já pagou e acha que foi golpe? Fale com o seu banco o quanto antes e peça a devolução do Pix. O holocard não recebe esse dinheiro e não consegue devolver.</p>" : ""}
  <p><a href="/">Ir para o holocard</a></p>`
    : `<h1>Denunciar este cartão</h1>
  <p>Cartão: <strong>${escapeHtml(card.url.replace(/^https?:\/\//, ""))}</strong></p>
  ${state.error ? `<p class="error" role="alert">${escapeHtml(state.error)}</p>` : ""}
  <form method="post">
    <fieldset>
      <legend>Qual é o problema?</legend>
      ${Object.entries(reasonsFor(card))
        .map(
          ([value, label]) =>
            `<label><input type="radio" name="reason" value="${value}" required /> ${label}</label>`,
        )
        .join("\n      ")}
    </fieldset>
    <button>Enviar denúncia</button>
  </form>
  <p>Foi você quem fez o cartão? Dá para apagar na hora.</p>
  <p>No navegador em que você fez: abra o <a href="/">holocard</a>, entre em “Meus cartões”, escolha o cartão, toque em “Ajustar” e em “Apagar cartão e imagem”.</p>
  <p>Em outro aparelho: entre em “Abrir cartão” com o link e a senha. Se você não criou uma senha, envie o aviso acima.</p>`;
  return plainPage("Denunciar cartão", body);
}

/** The shell of the small server-rendered pages. `body` is trusted markup. */
export function plainPage(title: string, body: string): string {
  const colors = azulejoColors({ accent: "natal", customColor: "#000000" });
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title} · Holocard</title>
  <meta name="theme-color" content="${colors.deep}" />
  <style>
  ${fontFaces()}
  html{background:white;border-top:14px solid ${colors.deep}}
  body{max-width:560px;margin:0 auto;padding:32px 20px;color:${colors.dark};font:1.05rem/1.5 ${FONT_STACK}}
  h1{font-size:2.1rem;font-weight:850;font-stretch:115%;line-height:1.02;letter-spacing:-.045em}
  h2{margin-top:32px;font-size:1.25rem;font-weight:800;line-height:1.2;letter-spacing:-.02em}
  strong{overflow-wrap:anywhere}
  fieldset{display:grid;gap:4px;margin:24px 0;padding:0;border:0}
  legend{margin-bottom:8px;font-weight:700}
  label{display:flex;gap:12px;align-items:center;min-height:44px}
  input{flex:none;width:22px;height:22px;accent-color:${colors.deep}}
  button{padding:15px 20px;border:0;color:white;background:${colors.deep};font:inherit;font-weight:700;cursor:pointer}
  a{color:inherit}
  :focus-visible{outline:3px solid ${colors.dark};outline-offset:3px}
  .error{color:oklch(.48 .19 28);font-weight:700}
  </style>
</head>
<body>
  ${body}
</body>
</html>`;
}
