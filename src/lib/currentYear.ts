/** The year to show for "now". Dates of real events (articles, policies) stay written out. */
export function currentYear(date: Date = new Date()): number {
  return date.getFullYear();
}
