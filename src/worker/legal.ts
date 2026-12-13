// Who sells and the contact come from the SELLER_* vars; pixEnabled() keeps the
// pages off without them.
import { escapeHtml } from "@/core/card";
import { PRICE_CENTS } from "@/core/types";
import { plainPage } from "./report";

const PRICE = `R$\u00a0${(PRICE_CENTS / 100).toFixed(2).replace(".", ",")}`;
const LINKS = `<p><a href="/">Voltar para o holocard</a> · <a href="/termos">Termos</a> · <a href="/privacidade">Privacidade</a> · <a href="/reembolso">Reembolso</a></p>`;

type LegalPath = "/termos" | "/privacidade" | "/reembolso";

export function legalPage(path: LegalPath, env: Env): string {
  const [name, cnpj, contact] = [env.SELLER_NAME, env.SELLER_CNPJ, env.SELLER_CONTACT].map((value) =>
    escapeHtml(value?.trim() ?? ""),
  );
  const seller = `<h2>Quem responde pelo site</h2>
  <p>${name}, CNPJ ${cnpj}. Contato: ${contact}.</p>`;
  return PAGES[path](seller, contact ?? "");
}

const PAGES: Record<LegalPath, (seller: string, contact: string) => string> = {
  "/termos": (seller) => plainPage(
    "Termos de uso",
    `<h1>Termos de uso</h1>
  <p>O holocard transforma uma foto e uma mensagem em um cartão com link próprio. Ao fazer um cartão, você concorda com estes termos.</p>
  <h2>O que é grátis</h2>
  <p>Fazer, editar, mandar e apagar cartões, com todos os temas e modelos e o endereço que você escolher. O cartão grátis leva o selo “holocard ✦”.</p>
  <h2>O que é pago</h2>
  <p>Por ${PRICE}, uma vez só, um cartão fica sem o selo e ganha dois acabamentos: neve animada e moldura especial. O pagamento é por Pix e vale só para aquele cartão. Não é assinatura. Os extras entram quando o Pix é confirmado, quase sempre em segundos. As condições de devolução estão em <a href="/reembolso">Reembolso</a>.</p>
  <h2>O que você confirma</h2>
  <p>Que é maior de 18 anos e que pode publicar a foto e o texto. Se a foto mostra uma criança, que você é responsável por ela ou tem a autorização de quem é.</p>
  <h2>O que não pode</h2>
  <p>Nudez, violência, ódio, ofensa, golpe, ou foto de alguém que não autorizou. Uma verificação automática barra parte disso antes de publicar. Todo cartão tem um link para denunciar, e um cartão que quebre estas regras pode ser apagado.</p>
  <h2>Seu cartão e sua senha</h2>
  <p>A foto e o texto continuam sendo seus. Você autoriza o holocard a guardar e mostrar os dois para quem abrir o link. A senha é opcional.</p>
  <ul>
    <li>Com o link e a senha, você edita ou apaga o cartão em qualquer aparelho.</li>
    <li>Sem senha, isso só funciona no navegador em que o cartão foi feito, e ele pode apagar esse acesso sozinho. No iPhone, isso pode acontecer depois de 7 dias sem visitar o site. Crie uma senha para não perder o acesso, mesmo em um cartão com extras pagos.</li>
  </ul>
  ${seller}
  ${LINKS}`,
  ),
  "/privacidade": (seller) => plainPage(
    "Privacidade",
    `<h1>Privacidade</h1>
  <h2>O que fica público</h2>
  <p>A foto e o texto do cartão podem ser vistos por qualquer pessoa que tenha o link. Pedimos aos buscadores que não mostrem os cartões.</p>
  <h2>O que guardamos enquanto o cartão existir</h2>
  <ul>
    <li>A foto, a imagem de prévia, o texto que você escreveu, os pedidos de ajuste e as versões do cartão.</li>
    <li>As chaves de edição e a senha, se você criar uma, transformadas em código. Não guardamos a senha em texto.</li>
  </ul>
  <h2>O que guardamos por 90 dias</h2>
  <p>Dados de uso: a página aberta (no caso de um cartão, o endereço dele), a data, o país, a rede e a faixa do seu IP (não o IP completo), o navegador, de onde veio a visita e um código que muda todo dia, usado para contar visitantes. Entram aqui também o número do pedido e o valor de cada pagamento.</p>
  <h2>O que guardamos sem prazo para apagar</h2>
  <ul>
    <li>Códigos feitos a partir do seu IP, com a data e a quantidade de usos, para limitar abuso.</li>
    <li>Denúncias: o motivo, o endereço e o número do cartão. Não anotamos quem denunciou.</li>
    <li>Pedidos de Pix, pagos ou não: o número do pedido e do cartão, o código do Pix, o valor, a situação e as datas. Não guardamos seu nome, seu CPF nem dados do banco.</li>
  </ul>
  <p>Seu navegador guarda os cartões que você fez ou abriu nele, com as chaves para continuar editando. Ele pode apagar isso sozinho: no iPhone, depois de 7 dias sem visitar o site. Por isso, crie uma senha se quiser continuar com acesso ao cartão. Não usamos cookies de propaganda.</p>
  <h2>Quem mais recebe dados</h2>
  <ul>
    <li>Cloudflare: hospeda o site e roda a IA que confere a foto e o texto antes de publicar e que reescreve o texto quando você pede. Também mantém registros técnicos dos acessos e cópias de segurança do banco de dados, que se apagam sozinhos.</li>
    <li>AbacatePay: processa o Pix e recebe os dados do pagamento, como nome e CPF de quem paga.</li>
  </ul>
  <h2>Como apagar</h2>
  <p>Abra o cartão em “Meus cartões”, toque em “Ajustar” e escolha “Apagar cartão e foto”. A foto, o texto, as versões e a senha saem do site na hora. O cartão ainda pode aparecer por até 5 minutos, quem já abriu pode ter uma cópia no aparelho, e o texto pode ficar até 30 dias nas cópias de segurança do banco de dados.</p>
  <p>Apagar o cartão não apaga os dados de uso, as denúncias, os códigos contra abuso nem os pedidos de Pix. Eles seguem os prazos acima.</p>
  <p>Perdeu o acesso ao cartão? Escreva para o contato no fim desta página.</p>
  <p>Apareceu em um cartão sem autorizar? Use o link “Denunciar”, embaixo do cartão.</p>
  ${seller}
  ${LINKS}`,
  ),
  "/reembolso": (seller, contact) => plainPage(
    "Reembolso",
    `<h1>Reembolso</h1>
  <p>Se você se arrepender, devolvemos 100% do valor. Peça em até 7 dias depois do pagamento. Não precisa explicar o motivo.</p>
  <p>Para pedir: ${contact}. Mande o link do cartão e a data do Pix.</p>
  <h2>Como funciona</h2>
  <ul>
    <li>O valor inteiro, ${PRICE}, volta para a conta que fez o Pix em até 10 dias úteis.</li>
    <li>O cartão continua no ar, na versão grátis: o selo volta e os acabamentos extras saem.</li>
    <li>Se você pagou duas vezes pelo mesmo cartão, devolvemos a cobrança repetida.</li>
  </ul>
  <h2>Se você apagar o cartão</h2>
  <p>Apagar o cartão não devolve o dinheiro sozinho. Dentro dos 7 dias, o pedido de reembolso continua valendo.</p>
  ${seller}
  ${LINKS}`,
  ),
};
