import type { Fact, Message } from '../../types/delivery';

/** Facts shown as numbered evidence: open or confirmed, excluding open questions. */
export function numberedFacts(facts: Fact[]): Fact[] {
  return facts.filter(
    (f) => f.kind !== 'question' && ['proposed', 'invalid', 'confirmed'].includes(f.state),
  );
}

export type Segment = { text: string; fact?: Fact; number?: number };

/** Split a message into plain text and highlighted quotes, skipping overlapping quotes. */
export function segments(message: Message, numbered: Fact[]): Segment[] {
  const ranges = numbered
    .map((fact, i) => ({ fact, number: i + 1, start: message.text.indexOf(fact.quote) }))
    .filter((r) => r.fact.message_id === message.id && r.fact.quote && r.start >= 0)
    .sort((a, b) => a.start - b.start);
  const out: Segment[] = [];
  let at = 0;
  for (const r of ranges) {
    if (r.start < at) continue;
    if (r.start > at) out.push({ text: message.text.slice(at, r.start) });
    out.push({ text: r.fact.quote, fact: r.fact, number: r.number });
    at = r.start + r.fact.quote.length;
  }
  if (at < message.text.length) out.push({ text: message.text.slice(at) });
  return out;
}
