/** "1 ambiente", "0 ambientes", "1.234 membros": número com a palavra no singular ou plural. */
export function countLabel(n: number, singular: string, plural: string): string {
  return `${n.toLocaleString("pt-BR")} ${n === 1 ? singular : plural}`;
}
