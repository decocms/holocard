// Who sells and the contact come from the SELLER_* vars; pixEnabled() keeps the
// pages off without them.
import { escapeHtml } from "@/core/card";
import { HYBRID_PRICE_CENTS, HYBRID_UNPAID_DAYS } from "@/core/hibrido";
import { IMAGE_DAYS, IMAGE_PACKS, IMAGE_REFUSALS, PRICE_CENTS } from "@/core/types";
import { hybridEnabled } from "./hibrido";
import { imagesEnabled } from "./pix";
import { plainPage } from "./report";

const brl = (cents: number) => `R$\u00a0${(cents / 100).toFixed(2).replace(".", ",")}`;
const PRICE = brl(PRICE_CENTS);
const HYBRID_PRICE = brl(HYBRID_PRICE_CENTS);
const PACKS = new Intl.ListFormat("pt-BR", { type: "disjunction" }).format(
  IMAGE_PACKS.map(({ images, cents }) => `${images} por ${brl(cents)}`),
);
const LINKS = `<p><a href="/">Voltar para o holocard</a> · <a href="/termos">Termos</a> · <a href="/privacidade">Privacidade</a> · <a href="/reembolso">Reembolso</a></p>`;

type LegalPath = "/termos" | "/privacidade" | "/reembolso";

export function legalPage(path: LegalPath, env: Env): string {
  const [name, cnpj, contact] = [env.SELLER_NAME, env.SELLER_CNPJ, env.SELLER_CONTACT].map((value) =>
    escapeHtml(value?.trim() ?? ""),
  );
  const seller = `<h2>Quem responde pelo site</h2>
  <p>${name}, CNPJ ${cnpj}. Contato: ${contact}.</p>`;
  return PAGES[path](seller, contact ?? "", imagesEnabled(env), hybridEnabled(env));
}

const PAGES: Record<LegalPath, (seller: string, contact: string, images: boolean, hybrid: boolean) => string> = {
  "/termos": (seller, _contact, images, hybrid) => plainPage(
    "Termos de uso",
    `<h1>Termos de uso</h1>
  <p>O holocard transforma uma foto e uma mensagem em um cartão com link próprio. Ao fazer um cartão, você concorda com estes termos.</p>
  <h2>O que é grátis</h2>
  <p>Fazer, editar, mandar e apagar cartões, com todos os temas e modelos e o endereço que você escolher. O cartão grátis leva o selo “holocard ✦”.</p>
  <p>A caixinha com Pix também é grátis: não tem taxa${images ? ". Só a imagem feita por IA é paga, se você quiser uma" : " nem extras pagos"}.</p>
  <h2>O que é pago</h2>
  <p>Por ${PRICE}, uma vez só, um cartão fica sem o selo e ganha dois acabamentos: neve animada e moldura especial. O pagamento é por Pix e vale só para aquele cartão. Não é assinatura. Os extras entram quando o Pix é confirmado, quase sempre em segundos. As condições de devolução estão em <a href="/reembolso">Reembolso</a>.</p>${images ? `
  <p>Quem não tem foto pode comprar imagens feitas por IA: ${PACKS}. Também é por Pix e não é assinatura. Cada crédito faz uma imagem, e os créditos não vencem. Se der falha ou o pedido for recusado, o crédito volta sozinho.</p>
  <h2>Imagens feitas por IA</h2>
  <ul>
    <li>Você escreve o pedido e uma IA desenha. O resultado pode sair diferente do que você imaginou, e isso gasta o crédito.</li>
    <li>Não fazemos imagens de pessoas reais, de personagens conhecidos nem de marcas, nem nada do que está em “O que não pode”. Uma verificação automática confere o pedido e a imagem, e pode errar. Depois de alguns pedidos recusados, é preciso esperar um dia. Quando a imagem já foi feita e a verificação a recusa, o crédito volta até ${IMAGE_REFUSALS} vezes em cada pacote. Depois disso, ele é gasto.</li>
    <li>Por dia, fazemos um número limitado de imagens. Quando ele acaba, o site avisa antes de vender, e quem já tem créditos usa no dia seguinte.</li>
    <li>Não existe conta. Quem tem o seu link particular usa os seus créditos e vê as suas imagens. Guarde o link: sem ele e sem o navegador em que você comprou, não conseguimos devolver o acesso.</li>
    <li>Imagens que você não usar são apagadas depois de ${IMAGE_DAYS} dias. A que você puser em um cartão fica com o cartão.</li>
  </ul>` : ""}${hybrid ? `
  <h2>Cartão com IA, feito com a sua foto</h2>
  <ul>
    <li>Você manda uma foto e uma frase, e uma IA pinta o cenário e os enfeites em volta de quem está na foto. O rosto continua sendo a sua foto, sem retoque. A frase sai como você escreveu.</li>
    <li>Fazer o cartão e ver como ficou não custa nada. Até você pagar, só o aparelho em que ele foi feito vê o cartão. Quem abrir o link antes disso vê só o verso, fechado.</li>
    <li>Para liberar o link para todo mundo: ${HYBRID_PRICE} por Pix, uma vez só, para aquele cartão. Não é assinatura. O link abre assim que o Pix é confirmado.</li>
    <li>O resultado pode sair diferente do que você imaginou. Por isso você vê antes de pagar. Se a foto não servir (tremida, escura, longe ou sem ninguém), o site avisa e nada é cobrado.</li>
    <li>Por aparelho e por dia, e para o site todo, fazemos um número limitado desses cartões. Quando ele acaba, o site avisa.</li>
    <li>O cartão que não for liberado em ${HYBRID_UNPAID_DAYS} dias é apagado, com a foto e a arte.</li>
  </ul>` : ""}
  <h2>Caixinha com Pix</h2>
  <p>Na página da caixinha, quem trabalha põe a própria chave Pix no cartão para receber contribuições de fim de ano. Contribuir é opcional, e quem paga escolhe o valor.</p>
  <ul>
    <li>O Pix vai direto da conta de quem paga para a conta da chave. O holocard não participa do pagamento: não recebe o dinheiro, não fica sabendo quem pagou e não consegue cancelar nem devolver.</li>
    <li>O holocard não confere quem fez a caixinha nem de quem é a chave. Antes de pagar, veja se o nome que o banco mostra é o da pessoa certa.</li>
    <li>Quem faz a caixinha confirma que a chave é sua, ou que o dono dela autorizou, e que o pedido é verdadeiro. Pedir no lugar de outra pessoa sem autorização é golpe.</li>
  </ul>
  <h2>O que você confirma</h2>
  <p>Que é maior de 18 anos e que pode publicar a foto, o texto e, na caixinha, a chave Pix. Se a foto mostra uma criança, que você é responsável por ela ou tem a autorização de quem é.</p>
  <h2>O que não pode</h2>
  <p>Nudez, violência, ódio, ofensa, golpe, ou foto de alguém que não autorizou. Uma verificação automática barra parte disso antes de publicar. Todo cartão tem um link para denunciar, e um cartão que quebre estas regras pode ser apagado.</p>
  <h2>Seu cartão e sua senha</h2>
  <p>A foto, o texto e a chave Pix continuam sendo seus. Você autoriza o holocard a guardar e mostrar tudo isso para quem abrir o link. A senha é opcional.</p>
  <ul>
    <li>Com o link e a senha, você edita ou apaga o cartão em qualquer aparelho.</li>
    <li>Sem senha, isso só funciona no navegador em que o cartão foi feito, e ele pode apagar esse acesso sozinho. No iPhone, isso pode acontecer depois de 7 dias sem visitar o site. Crie uma senha para não perder o acesso, mesmo em um cartão com extras pagos. Na caixinha, sem acesso você não consegue trocar a chave Pix.</li>
  </ul>
  ${seller}
  ${LINKS}`,
  ),
  "/privacidade": (seller, _contact, images, hybrid) => plainPage(
    "Privacidade",
    `<h1>Privacidade</h1>
  <h2>O que fica público</h2>
  <p>A foto e o texto do cartão podem ser vistos por qualquer pessoa que tenha o link. Pedimos aos buscadores que não mostrem os cartões.</p>
  <p>Na caixinha, isso inclui a chave Pix e o nome de quem recebe. Se a chave for seu CPF, celular ou e-mail, quem tem o link consegue ver. Para não mostrar esses dados, use uma chave aleatória.</p>
  <h2>O que guardamos enquanto o cartão existir</h2>
  <ul>
    <li>A foto, a imagem de prévia, o texto que você escreveu, os pedidos de ajuste e as versões do cartão.</li>
    <li>Na caixinha, a chave Pix e o nome de quem recebe. Se você trocar a chave, a antiga ainda pode aparecer por até 5 minutos, e até 30 dias nas cópias de segurança do banco de dados.</li>
    <li>As chaves de edição e a senha, se você criar uma, transformadas em código. Não guardamos a senha em texto.</li>
  </ul>${images ? `
  <h2>O que guardamos das imagens feitas por IA</h2>
  <ul>
    <li>O pedido que você escreveu e a imagem, por ${IMAGE_DAYS} dias. Só quem tem o seu link particular consegue ver. Se você usar a imagem em um cartão, a cópia do cartão segue as regras do cartão.</li>
    <li>Para apagar uma imagem antes, abra “Criar com IA” e toque em “Apagar esta imagem”. O pedido escrito vai junto, e o crédito continua usado. O texto do pedido ainda pode ficar até 30 dias nas cópias de segurança do banco de dados.</li>
    <li>A chave do seu link particular, transformada em código. O link em si fica só com você e no seu navegador.</li>
    <li>Depois desse prazo, só o registro de que um crédito foi usado, com a data.</li>
  </ul>` : ""}${hybrid ? `
  <h2>O cartão com IA, feito com a sua foto</h2>
  <ul>
    <li>A foto, a frase e a arte feita pela IA. Até o pagamento, só o aparelho que fez o cartão consegue ver, por um cookie que guarda o acesso de edição. Depois do pagamento, segue as regras de qualquer cartão.</li>
    <li>Se o cartão não for liberado em ${HYBRID_UNPAID_DAYS} dias, apagamos a foto, a frase e a arte.</li>
  </ul>` : ""}
  <h2>O que guardamos por 90 dias</h2>
  <p>Dados de uso: a página aberta (no caso de um cartão, o endereço dele), a data, o país, a rede e a faixa do seu IP (não o IP completo), o navegador, de onde veio a visita e um código que muda todo dia, usado para contar visitantes. Na caixinha, também quando alguém toca em “Copiar Pix”, sem a chave e sem saber se a pessoa pagou. Entram aqui ainda o número do pedido e o valor de cada pagamento feito ao holocard.</p>
  <h2>O que guardamos sem prazo para apagar</h2>
  <ul>
    <li>Códigos feitos a partir do seu IP, com a data e a quantidade de usos, para limitar abuso.</li>
    <li>Denúncias: o motivo, o endereço e o número do cartão. Não anotamos quem denunciou.</li>
    <li>Pedidos de Pix dos extras pagos do holocard${images ? " e das imagens feitas por IA" : ""}, pagos ou não: o número do pedido e do cartão${images ? " ou o código da chave das imagens" : ""}, o código do Pix, o valor, a situação e as datas. Desses pedidos não guardamos nome, CPF nem dados do banco de quem paga.</li>
  </ul>
  <p>Seu navegador guarda os cartões que você fez ou abriu nele, com a chave Pix no caso da caixinha, e o acesso para continuar editando${images ? ", além da chave das suas imagens feitas por IA" : ""}. Ele pode apagar isso sozinho: no iPhone, depois de 7 dias sem visitar o site. Por isso, crie uma senha se quiser continuar com acesso ao cartão. Não usamos cookies de propaganda.</p>
  <h2>Quem mais recebe dados</h2>
  <ul>
    <li>Cloudflare: hospeda o site e roda a IA que confere a foto e o texto antes de publicar e que reescreve o texto quando você pede. A chave Pix da caixinha não vai para a IA. Também mantém registros técnicos dos acessos e cópias de segurança do banco de dados, que se apagam sozinhos.</li>
    <li>AbacatePay: processa o Pix dos extras pagos${images ? " e das imagens" : ""} e recebe os dados desse pagamento, como nome e CPF de quem paga. Não participa da caixinha.</li>${images ? `
    <li>OpenRouter e Google, empresas dos Estados Unidos: recebem o texto do seu pedido de imagem para a IA desenhar, e nada mais sobre você. Mandamos cada pedido com a opção de não guardar e não usar para treinar a IA. Mesmo assim, não escreva dados pessoais no pedido.</li>` : ""}${hybrid ? `
    <li>OpenRouter e Google, empresas dos Estados Unidos: no cartão com IA, recebem a foto e a frase para recortar quem está na foto e pintar a arte. Mandamos tudo com a opção de não guardar e não usar para treinar a IA.</li>` : ""}
  </ul>
  <h2>Como apagar</h2>
  <p>Abra o cartão em “Meus cartões”, toque em “Ajustar” e escolha “Apagar cartão e imagem”. A foto, o texto, as versões, a senha e a chave Pix da caixinha saem do site na hora. O cartão ainda pode aparecer por até 5 minutos, quem já abriu pode ter uma cópia no aparelho, e o texto e a chave Pix podem ficar até 30 dias nas cópias de segurança do banco de dados.</p>
  <p>Apagar o cartão não apaga os dados de uso, as denúncias, os códigos contra abuso nem os pedidos de Pix. Eles seguem os prazos acima.</p>
  <p>Perdeu o acesso ao cartão? Escreva para o contato no fim desta página.</p>
  <p>Apareceu em um cartão sem autorizar? Use o link “Denunciar”, embaixo do cartão.</p>
  ${seller}
  ${LINKS}`,
  ),
  "/reembolso": (seller, contact, images, hybrid) => plainPage(
    "Reembolso",
    `<h1>Reembolso</h1>
  <p>Se você se arrepender, devolvemos 100% do valor. Peça em até 7 dias depois do pagamento. Não precisa explicar o motivo.</p>
  <p>Para pedir: ${contact}. Mande o link do cartão e a data do Pix.</p>
  <h2>Como funciona</h2>
  <ul>
    <li>O valor inteiro, ${PRICE}, volta para a conta que fez o Pix em até 10 dias úteis.</li>
    <li>O cartão continua no ar, na versão grátis: o selo volta e os acabamentos extras saem.</li>
    <li>Se você pagou duas vezes pelo mesmo cartão, devolvemos a cobrança repetida.</li>
  </ul>${images ? `
  <h2>Imagens feitas por IA</h2>
  <ul>
    <li>Vale a mesma regra: em até 7 dias depois do pagamento, devolvemos o valor inteiro do pacote.</li>
    <li>Em vez do link do cartão, mande o número do pedido. Ele está na janela das imagens, em “Meu link e meus pedidos”. Não mande o seu link particular para ninguém, nem para nós.</li>
    <li>Com a devolução, os créditos que sobraram daquele pacote saem. As imagens já feitas continuam com você.</li>
    <li>Se der falha em uma imagem, você não precisa pedir nada: o crédito volta sozinho.</li>
  </ul>` : ""}${hybrid ? `
  <h2>Cartão com IA, feito com a sua foto</h2>
  <ul>
    <li>Vale a mesma regra: em até 7 dias depois do pagamento, devolvemos os ${HYBRID_PRICE}. Mande o link do cartão e a data do Pix.</li>
    <li>Com a devolução, o link volta a ficar fechado: só o aparelho que fez o cartão vê a frente.</li>
    <li>Como você vê o cartão antes de pagar, uma falha ao fazer a arte nunca é cobrada.</li>
  </ul>` : ""}
  <h2>Se você apagar o cartão</h2>
  <p>Apagar o cartão não devolve o dinheiro sozinho. Dentro dos 7 dias, o pedido de reembolso continua valendo.</p>
  <h2>Pix de uma caixinha</h2>
  <p>Este reembolso vale só para ${images ? "o que foi pago" : "os extras pagos"} ao holocard. O Pix de uma caixinha vai direto para a conta de quem recebe, e nós não conseguimos devolver. Fale com a pessoa. Se achar que foi golpe, fale logo com o seu banco e denuncie o cartão.</p>
  ${seller}
  ${LINKS}`,
  ),
};
