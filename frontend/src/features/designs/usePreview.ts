import { useState } from 'react';
import { sampleStops } from './data';

export function usePreview() {
  const [selected, setSelected] = useState(sampleStops[0].id);
  const [order, setOrder] = useState(sampleStops.map((stop) => stop.id));
  const [decisions, setDecisions] = useState<Record<string, 'confirmed' | 'rejected'>>({});
  const [clarifying, setClarifying] = useState<Record<string, boolean>>({});
  const [requests, setRequests] = useState<Record<string, string>>({});
  const [windows, setWindows] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState('');
  const [replies, setReplies] = useState<Record<string, string>>({});
  const stop = sampleStops.find((item) => item.id === selected)!;
  const decision = (id: string) => decisions[`${stop.id}:${id}`];
  const confirmed = stop.facts.filter((fact) => decision(fact.id) === 'confirmed');
  const pending = stop.facts.filter((fact) => !decision(fact.id));
  const note = confirmed
    .map((fact) => fact.note)
    .filter(Boolean)
    .join(' · ');
  const setDecision = (id: string, action: 'confirmed' | 'rejected') =>
    setDecisions((old) => ({ ...old, [`${stop.id}:${id}`]: action }));
  function moveLater() {
    setOrder((old) => {
      const next = [...old],
        index = next.indexOf(selected);
      if (index < next.length - 1) [next[index], next[index + 1]] = [next[index + 1], next[index]];
      return next;
    });
  }
  function acceptWindow() {
    setWindows((old) => ({ ...old, [selected]: requests[selected] }));
    setRequests((old) => ({ ...old, [selected]: '' }));
    setClarifying((old) => ({ ...old, [selected]: false }));
  }
  function reset() {
    setSelected(sampleStops[0].id);
    setDecisions({});
    setClarifying({});
    setRequests({});
    setWindows({});
    setReplies({});
    setDraft('');
    setOrder(sampleStops.map((item) => item.id));
  }
  return {
    selected,
    setSelected,
    stop,
    order,
    decision,
    confirmed,
    pending,
    note,
    setDecision,
    moveLater,
    reset,
    draft,
    setDraft,
    window: windows[selected] || stop.window,
    windowFor: (id: string) => windows[id] || sampleStops.find((item) => item.id === id)!.window,
    request: requests[selected],
    clarifying: clarifying[selected],
    reply: replies[selected],
    offerWindows: () => setClarifying((old) => ({ ...old, [selected]: true })),
    requestWindow: (value: string) => setRequests((old) => ({ ...old, [selected]: value })),
    acceptWindow,
    saveReply: () => {
      if (draft.trim()) {
        setReplies((old) => ({ ...old, [selected]: draft.trim() }));
        setDraft('');
      }
    },
    pendingCount: sampleStops.filter((item) =>
      item.facts.some((fact) => !decisions[`${item.id}:${fact.id}`]),
    ).length,
  };
}

export type Preview = ReturnType<typeof usePreview>;
