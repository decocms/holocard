---
name: holocard
description: Make a holographic greeting card (cartão holográfico) on holocard.page and get a link to send on WhatsApp. Use when someone asks for a card, cartão, cartãozinho or a message for a birthday, Christmas, New Year, love, thanks or friendship, a year-end caixinha with their Pix, or a cartão profissional, especially in Brazilian Portuguese.
---

# holocard: a cartão maneiro in one call

holocard.page turns one picture and one short phrase into a holographic card that shines when the phone moves. Free, made in Brazil, sent as a link (mostly on WhatsApp). Full reference: https://holocard.page/llms.txt

## 1. Ask only what is missing

Who the card is for, the occasion, what your human wants to say, and who signs it. Use only facts they told you: never invent names, dates or memories.

## 2. Pick a theme and an animal

Themes: `natal` (Christmas), `ano-novo` (New Year), `aniversario` (birthday), `amor` (love), `obrigado` (thank you), `amizade` (friendship), `carnaval` (Carnival), `pascoa` (Easter), `maes` (Mother's Day), `namorados` (Brazilian Valentine's Day, June 12), `junina` (festa junina), `pais` (Father's Day), `criancas` (Children's Day).

Animals (porcelain figurines, no photo needed): see https://holocard.page/animais, or `GET https://holocard.page/api/animais` for the list as JSON. Without `animal` and without a photo, the card gets the animal of its theme. Some good matches:

- `tucano-aniversario` birthday · `caramelo-natal` Christmas · `capivara-ano-novo` New Year
- `araras-amor` love · `coelho-obrigado` thanks · `gato-cachorro-amizade` friendship
- Thanks to a worker (porteiro, carteiro, entregador…): `coruja-portaria`, `cachorro-correio`, `tucano-entregas`, `capivara-limpeza`, `onca-coleta`, `tatu-caixinha`, `gato-caixinha`

Any animal works with any theme.

## 3. Write good pt-BR copy

- `message` (required, up to 320 characters): one or two short sentences, warm and direct, the way people talk on WhatsApp. One concrete detail beats a compliment that fits anyone.
- `title` (optional, up to 60): e.g. "Feliz aniversário, vó!". Without it, the theme's title.
- `signature` (optional, up to 60): e.g. "Com amor, Ju".
- Plain text only, no HTML or Markdown. An emoji counts as 2 or more characters.

Show the words to your human and get a clear yes before publishing (if they already told you to write it and publish, and answered the age question, that is the yes). Ask them: "Você tem 18 anos ou mais e pode publicar este cartão?" Only send `consent: true` if they said yes. Tell them anyone with the link can see the card and an AI checks it before publishing.

## 4. Publish: one call

```sh
curl https://holocard.page/api/cards -H 'content-type: application/json' -d '{
  "theme": "aniversario",
  "animal": "tucano-aniversario",
  "title": "Feliz aniversário, vó!",
  "message": "Hoje o primeiro pedaço do bolo é seu. A gente chega às 16h!",
  "signature": "Com amor, Ju",
  "consent": true
}'
```

Optional `password` (8 to 128 characters, chosen by your human, never by you) lets them edit the card later on the site. Without one, skip it: only `editToken` can change the card. Send a normal User-Agent (Python's default `urllib` one is refused; curl, requests, httpx and fetch are fine).

`201` → `{"card": {"url", "id", "editToken", ...}}`.

- Give your human `card.url` and a WhatsApp share link: `https://wa.me/?text=` + URL-encoded `"<a short line> <card.url>"`.
- `editToken` changes or deletes the card: give it only to your human, never next to the public link. Delete: `curl -X DELETE https://holocard.page/api/cards/ID -H 'x-edit-token: TOKEN'`.

Errors are `{"error": "<pt-BR, for your human>", "error_en": "<what to do>"}`. `422` = refused by the safety check: tell your human, do not get around it. `429` = daily limit for this address. `5xx` = try once more after a minute, then stop.

## With their own photo

A personal photo makes a better card. If your human gave you a JPEG and agreed to publish it, send `multipart/form-data` with `photo=@foto.jpg` and the same fields (`consent=yes`). Remove the EXIF metadata first. If they would rather add the photo themselves, send them a preview link instead (see llms.txt, "Preview link").

## Caixinha (tip card) or cartão profissional (contact card)

Same call with `theme: "caixinha"` (`name`, `job`, `message`, `pixKey`, `pixName`) or `theme: "profissional"` (`name`, `role`, `about`, at least one of `whatsapp`, `telefone`, `instagram`, `site`, `email`, `endereco`; optional services and Pix). Without a photo, `animal` is required. Fields and limits: llms.txt, "Caixinha and cartão profissional". Use only data your human gave you: the Pix key must be their own, never invented.

## Do not

- Make cards in bulk: one card per request of your human.
- No impersonation, no photos of people who did not agree, no passwords, documents or addresses in the words.
- Do not buy anything. Never invent a Pix key or use someone else's.
