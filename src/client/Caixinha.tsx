import { formatPixKey, PIX_KEY_LABELS, type PixKeyKind, readPixKey } from "@/core/brcode";
import { CAIXINHA_JOBS, type CaixinhaJob, caixinhaManifest, JOB_MAX } from "@/core/caixinha";

export interface PixDraft {
  typed: string;
  /** Asked only when the numbers could be a CPF or a phone. */
  kind?: PixKeyKind;
  name: string;
}

export interface CaixinhaDraft {
  name: string;
  job: CaixinhaJob;
  otherJob: string;
  /** Null while it still follows the job. */
  message: string | null;
  pix: PixDraft;
}

export const NEW_PIX: PixDraft = { typed: "", name: "" };
export const NEW_CAIXINHA: CaixinhaDraft = {
  name: "",
  job: "portaria",
  otherJob: "",
  message: null,
  pix: NEW_PIX,
};

const jobOf = ({ job, otherJob }: CaixinhaDraft) =>
  job === "outro" ? otherJob.trim() : CAIXINHA_JOBS[job].label;
const messageOf = ({ job, message }: CaixinhaDraft) => message ?? CAIXINHA_JOBS[job].message;

/** The card beside the form, with stand-ins for what is still empty. */
export function caixinhaPreview(draft: CaixinhaDraft) {
  return caixinhaManifest({
    name: draft.name.trim() || "Seu nome",
    job: jobOf(draft),
    message: messageOf(draft).trim() || CAIXINHA_JOBS[draft.job].message,
  });
}

/** The key as it will be published, or what is still wrong with it. */
export function readPixDraft({ typed, kind }: PixDraft): { key: string; kind: PixKeyKind } | string {
  if (!typed.trim()) return "Escreva a sua chave Pix.";
  const readings = readPixKey(typed);
  if (readings.length === 0) return "Essa chave Pix não é válida. Confira os números e as letras.";
  const chosen = readings.length === 1 ? readings[0] : readings.find((reading) => reading.kind === kind);
  return chosen ?? "Diga se esses números são um CPF ou um celular.";
}

/** What POST /api/cards expects, or the first thing the person still has to fix. */
export function caixinhaFields(draft: CaixinhaDraft): Record<string, string> | string {
  if (!draft.name.trim()) return "Escreva o seu nome ou o da equipe.";
  if (!jobOf(draft)) return "Escreva qual é o seu trabalho.";
  if (!messageOf(draft).trim()) return "Escreva o seu recado.";
  const pix = readPixDraft(draft.pix);
  if (typeof pix === "string") return pix;
  if (!draft.pix.name.trim()) return "Escreva o nome de quem recebe, como está no banco.";
  return {
    theme: "caixinha",
    name: draft.name.trim(),
    job: jobOf(draft),
    message: messageOf(draft).trim(),
    pixKey: pix.key,
    pixKind: pix.kind,
    pixName: draft.pix.name.trim(),
  };
}

export function CaixinhaFields({
  draft,
  onChange,
}: {
  draft: CaixinhaDraft;
  onChange: (draft: CaixinhaDraft) => void;
}) {
  const message = messageOf(draft);
  return (
    <>
      <label className="field">
        <span>Seu nome ou o da equipe</span>
        <input
          value={draft.name}
          maxLength={60}
          autoComplete="name"
          placeholder="Ex.: Cida, ou Equipe da manhã"
          onChange={(event) => onChange({ ...draft, name: event.target.value })}
        />
      </label>

      <fieldset className="themes jobs">
        <legend>Seu trabalho</legend>
        {(Object.keys(CAIXINHA_JOBS) as CaixinhaJob[]).map((job) => (
          <label key={job} className="theme-chip">
            <input
              className="theme-radio"
              type="radio"
              name="job"
              value={job}
              checked={draft.job === job}
              onChange={() => onChange({ ...draft, job })}
            />
            {CAIXINHA_JOBS[job].label}
          </label>
        ))}
      </fieldset>
      {draft.job === "outro" ? (
        <label className="field">
          <span>Qual é o seu trabalho?</span>
          <input
            value={draft.otherJob}
            maxLength={JOB_MAX}
            placeholder="Ex.: Jardinagem"
            onChange={(event) => onChange({ ...draft, otherJob: event.target.value })}
          />
        </label>
      ) : null}

      <label className="field">
        <span>Seu recado</span>
        <textarea
          value={message}
          maxLength={320}
          rows={3}
          aria-describedby="message-help"
          onChange={(event) => onChange({ ...draft, message: event.target.value })}
        />
        <small id="message-help">
          {message.length > 240 ? `${message.length}/320` : "Pode mudar do seu jeito."}
        </small>
      </label>

      <PixFields draft={draft.pix} onChange={(pix) => onChange({ ...draft, pix })} />
    </>
  );
}

/** Used to make a caixinha and, later, to change its key. */
export function PixFields({
  draft,
  onChange,
}: {
  draft: PixDraft;
  onChange: (draft: PixDraft) => void;
}) {
  const readings = readPixKey(draft.typed);
  const pix = readPixDraft(draft);
  return (
    <div className="pix-fields">
      <label className="field">
        <span>Sua chave Pix</span>
        <input
          value={draft.typed}
          maxLength={100}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Cole ou digite a chave"
          aria-describedby="pix-read pix-privacy"
          onChange={(event) => onChange({ ...draft, typed: event.target.value, kind: undefined })}
        />
      </label>
      {readings.length > 1 ? (
        <fieldset className="themes pix-kinds">
          <legend>Esses números são o seu…</legend>
          {readings.map((reading) => (
            <label key={reading.kind} className="theme-chip">
              <input
                className="theme-radio"
                type="radio"
                name="pix-kind"
                checked={draft.kind === reading.kind}
                onChange={() => onChange({ ...draft, kind: reading.kind })}
              />
              {PIX_KEY_LABELS[reading.kind]}
            </label>
          ))}
        </fieldset>
      ) : null}
      <p className="pix-read" id="pix-read" role="status">
        {!draft.typed.trim() ? null : typeof pix !== "string" ? (
          <>
            {PIX_KEY_LABELS[pix.kind]}: <strong>{formatPixKey(pix)}</strong>
            <br />
            Está certo? Confira antes de publicar.
          </>
        ) : readings.length === 0 ? (
          "Ainda não parece uma chave Pix. Confira."
        ) : null}
      </p>
      <p className="screen-note" id="pix-privacy">
        <strong>Quem tiver o link consegue ver a chave.</strong> Para não mostrar seu CPF ou celular, crie uma
        chave aleatória no app do seu banco e cole aqui.
      </p>
      <label className="field">
        <span>Nome de quem recebe, como está no banco</span>
        <input
          value={draft.name}
          maxLength={60}
          placeholder="Ex.: Maria Aparecida da Silva"
          aria-describedby="pix-name-help"
          onChange={(event) => onChange({ ...draft, name: event.target.value })}
        />
      </label>
      <p className="screen-note" id="pix-name-help">
        Aparece no cartão, para conferirem antes de pagar.
      </p>
    </div>
  );
}
