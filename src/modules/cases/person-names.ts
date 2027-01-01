/**
 * Primeiros nomes mais comuns no Brasil (sem acento e com acento), usados como rede de segurança da
 * anonimização: um nome da lista com inicial maiúscula no começo de frase, antes de vírgula ou seguido
 * de sobrenome vira <nome>. Não pretende ser completa; a primeira camada são os nomes conhecidos do
 * ticket (organização, solicitante, agentes) e as regras de saudação/despedida.
 */
const NAMES = `
Adriana Adriano Alan Alessandra Alex Alexandre Aline Amanda Ana Anderson Andre André Andrea Andréa Andreia Andréia Angela Ângela Antonio Antônio
Arthur Artur Barbara Bárbara Beatriz Bianca Bruna Bruno Caio Camila Carla Carlos Carolina Caroline Cassio Cássio Cecilia Cecília Cesar César Cintia Cíntia
Claudia Cláudia Claudio Cláudio Cristiane Cristiano Cristina Cyntia Daniel Daniela Daniele Danilo Davi David Debora Débora Denise Diego Diogo Douglas
Edson Eduardo Elaine Eliane Elisa Emerson Erica Érica Erika Evandro Everton Fabiana Fabiano Fabio Fábio Fabricio Fabrício Felipe Fernanda Fernando
Flavia Flávia Flavio Flávio Francisco Gabriel Gabriela Gabriele Gilberto Giovana Giovanni Guilherme Gustavo Helena Heloisa Heloísa Henrique Hugo Igor
Isabel Isabela Isabella Italo Ítalo Ivan Jaqueline Jeferson Jefferson Jessica Jéssica Joana Joao João Jonas Jonathan Jorge Jose José Josiane Julia Júlia
Juliana Juliano Julio Júlio Karina Karen Kelly Larissa Laura Leandro Leonardo Leticia Letícia Lidiane Lilian Lívia Livia Lorena Lucas Luciana Luciano
Lucia Lúcia Luis Luís Luiz Luiza Luana Marcela Marcelo Marcia Márcia Marcio Márcio Marcos Marcus Maria Mariana Marina Mario Mário Marta Mateus Matheus
Mauricio Maurício Mauro Michele Michelle Miguel Milena Monica Mônica Murilo Natalia Natália Nathalia Nathália Nelson Nicolas Otavio Otávio Patricia
Patrícia Paula Paulo Pedro Priscila Rafael Rafaela Raquel Raul Regina Renan Renata Renato Ricardo Roberta Roberto Robson Rodolfo Rodrigo Rogerio Rogério
Ronaldo Rosana Rubens Samuel Sandra Sara Sergio Sérgio Silvia Sílvia Simone Sofia Suelen Tais Taís Talita Tamires Tatiana Thais Thaís Thiago Tiago
Valeria Valéria Vanessa Vera Victor Vinicius Vinícius Vitor Vitoria Vitória Viviane Wagner Washington Wellington Wesley Willian William Yasmin
`;

export const COMMON_FIRST_NAMES = new Set(NAMES.split(/\s+/).filter(Boolean));
