// DRAFTS: the owner approves this text before Pix is turned on. Still missing, and
// left out on purpose: who sells (name and CNPJ), address, and a contact for refunds.
import { PRICE_CENTS } from "@/core/types";
import { plainPage } from "./report";

const PRICE = `R$\u00a0${(PRICE_CENTS / 100).toFixed(2).replace(".", ",")}`;
const LINKS = `<p><a href="/">Voltar para o holocard</a> · <a href="/termos">Termos</a> · <a href="/privacidade">Privacidade</a> · <a href="/reembolso">Reembolso</a></p>`;

export const LEGAL_PAGES: Record<string, string> = {
  "/termos": plainPage(
    "Termos de uso",
    `<h1>Termos de uso</h1>
  <p>O holocard transforma uma foto e uma mensagem em um cartão com link próprio. Ao fazer um cartão, você concorda com estes termos.</p>
  <h2>O que é grátis</h2>
  <p>Fazer, editar, mandar e apagar cartões, com todos os modelos, o visual de Natal e o endereço que você escolher. O cartão grátis leva o selo “holocard ✦”.</p>
  <h2>O que é pago</h2>
  <p>Por ${PRICE}, uma vez só, um cartão fica sem o selo e ganha dois acabamentos: neve animada e moldura especial. O pagamento é por Pix e vale só para aquele cartão. Não é assinatura. Os extras entram quando o Pix é confirmado, quase sempre em segundos. As condições de devolução estão em <a href="/reembolso">Reembolso</a>.</p>
  <h2>O que você confirma</h2>
  <p>Que é maior de 18 anos e que pode publicar a foto e o texto. Se a foto mostra uma criança, que você é responsável por ela ou tem a autorização de quem é.</p>
  <h2>O que não pode</h2>
  <p>Nudez, violência, ódio, ofensa, golpe, ou foto de alguém que não autorizou. Uma verificação automática barra parte disso antes de publicar. Todo cartão tem um link para denunciar, e um cartão que quebre estas regras pode ser apagado.</p>
  <h2>Seu cartão e sua senha</h2>
  <p>A foto e o texto continuam sendo seus. Você autoriza o holocard a guardar e mostrar os dois para quem abrir o link. Guarde a senha: é com ela que você edita ou apaga o cartão em outro aparelho.</p>
  ${LINKS}`,
  ),
  "/privacidade": plainPage(
    "Privacidade",
    `<h1>Privacidade</h1>
  <h2>O que fica público</h2>
  <p>A foto e o texto do cartão podem ser vistos por qualquer pessoa que tenha o link. Pedimos aos buscadores que não mostrem os cartões.</p>
  <h2>O que guardamos</h2>
  <ul>
    <li>A foto, o texto que você escreveu, as versões do cartão e a senha, que fica embaralhada: ninguém consegue ler.</li>
    <li>Dados de uso: página aberta, país, rede aproximada, navegador e de onde veio a visita. Ficam por 90 dias, sem o seu endereço IP completo.</li>
    <li>Um código feito a partir do seu IP, usado para limitar abuso.</li>
    <li>Se você pagar: o número do pedido, o cartão, o valor e as datas. Não guardamos seu nome, CPF nem dados do banco.</li>
  </ul>
  <p>Seu navegador guarda uma chave para você continuar editando o último cartão. Não usamos cookies de propaganda.</p>
  <h2>Quem mais recebe dados</h2>
  <ul>
    <li>Cloudflare: hospeda o site e roda a IA que arruma o texto e confere a foto e o texto antes de publicar.</li>
    <li>AbacatePay: processa o Pix e recebe os dados do pagamento, como nome e CPF de quem paga.</li>
  </ul>
  <h2>Como apagar</h2>
  <p>Abra o cartão no editor e escolha “Apagar cartão e foto”. A foto e o texto saem dos nossos arquivos na hora e podem aparecer por até 5 minutos para quem abriu o link há pouco. Se houve pagamento, só o registro do pedido continua guardado.</p>
  <p>Apareceu em um cartão sem autorizar? Use o link “Denunciar”, embaixo do cartão.</p>
  ${LINKS}`,
  ),
  "/reembolso": plainPage(
    "Reembolso",
    `<h1>Reembolso</h1>
  <p>Se você se arrepender, devolvemos 100% do valor. Basta pedir em até 7 dias depois do pagamento. Não precisa explicar o motivo.</p>
  <h2>Como funciona</h2>
  <ul>
    <li>O valor inteiro, ${PRICE}, volta para a conta que fez o Pix em até 10 dias úteis.</li>
    <li>O cartão continua no ar, na versão grátis: o selo volta e os acabamentos extras saem.</li>
    <li>Se você pagou duas vezes pelo mesmo cartão, devolvemos a cobrança repetida.</li>
  </ul>
  <h2>Se você apagar o cartão</h2>
  <p>Apagar o cartão não devolve o dinheiro sozinho. Dentro dos 7 dias, o pedido de reembolso continua valendo.</p>
  ${LINKS}`,
  ),
};
