// What the person pastes into Claude, Codex or any agent that opens links. The agent learns
// the rest from llms.txt; the prompt only says what to ask, and that publishing waits for a yes.

export type AgentPromptKind = "normal" | "natal" | "caixinha" | "profissional";

export function agentPrompt(kind: AgentPromptKind, origin: string): string {
  const read = `Leia ${origin}/llms.txt e me ajude a fazer`;
  const end = `Antes de publicar, me mostre tudo o que vai no cartão e só publique se eu disser sim. Depois me mande o link do cartão, pronto para eu mandar no WhatsApp. Se não conseguir abrir o endereço, me avise.`;
  if (kind === "caixinha") {
    return `${read} a minha caixinha de fim de ano no holocard: um cartão com o meu recado e o meu Pix. Me pergunte meu nome, meu trabalho, o recado, a minha chave Pix e o nome do titular da conta. Use só a chave que eu te passar, nunca invente uma. Use uma foto minha, se eu mandar, ou um bichinho de ${origin}/animais que combine com o meu trabalho. ${end}`;
  }
  if (kind === "profissional") {
    return `${read} o meu cartão profissional no holocard: um link com os meus contatos. Me pergunte meu nome ou o do negócio, o que eu faço, uma frase sobre o trabalho, os contatos (WhatsApp, Instagram, site, endereço…), os serviços que quero listar e, se eu quiser, a minha chave Pix. Use só os dados que eu te passar, nunca invente. Use uma foto minha, se eu mandar, ou um bichinho de ${origin}/animais. ${end}`;
  }
  const what = kind === "natal" ? "um cartão de Natal" : "um cartão holográfico";
  return `${read} ${what} no holocard. Me pergunte para quem é, ${kind === "natal" ? "" : "a ocasião, "}o que eu quero dizer e quem assina. Escreva o texto e escolha um bichinho de ${origin}/animais, ou use uma foto minha, se eu mandar. ${end}`;
}
