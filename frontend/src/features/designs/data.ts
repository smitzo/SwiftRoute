export type DirectionId = 'ledger' | 'signal' | 'night' | 'field' | 'board';
export const directions: {
  id: DirectionId;
  name: string;
  style: string;
  description: string;
  colors: string[];
}[] = [
  {
    id: 'ledger',
    name: 'Dispatch Ledger',
    style: 'Brutalist Editorial / Industrial',
    description:
      'A paper manifest with strong rules, warm ink and orange handling labels. Dense enough for a working desk.',
    colors: ['#f3f0e7', '#252720', '#bd482c'],
  },
  {
    id: 'signal',
    name: 'Swiss Signal',
    style: 'Swiss / International',
    description:
      'White space, oversized type and precise red markers. A direct, highly ordered view of each decision.',
    colors: ['#ffffff', '#191919', '#d52d29'],
  },
  {
    id: 'night',
    name: 'Night Shift',
    style: 'Dark Cinematic / Industrial',
    description:
      'A charcoal dispatch console with amber highlights, clear evidence panels and a compact horizontal layout.',
    colors: ['#171b1c', '#dce3da', '#edb65a'],
  },
  {
    id: 'field',
    name: 'Field Notes',
    style: 'Japanese Minimalism / Editorial',
    description:
      'A quiet delivery notebook. Olive ink, generous margins and a single column for careful review.',
    colors: ['#f7f6ef', '#384936', '#9a653e'],
  },
  {
    id: 'board',
    name: 'Route Board',
    style: 'Bauhaus / Flat Design',
    description:
      'A blue and yellow work board. Three clear lanes connect the stop, the original reply and the driver’s instructions.',
    colors: ['#edece6', '#174bc5', '#f3d34f'],
  },
];

export type SampleFact = {
  id: string;
  kind: string;
  label: string;
  quote: string;
  note: string;
  warning?: string;
};
export type SampleStop = {
  id: string;
  name: string;
  area: string;
  address: string;
  window: string;
  message: string;
  facts: SampleFact[];
};
export const sampleStops: SampleStop[] = [
  {
    id: 'SR-142',
    name: 'Anaya Shah',
    area: 'Baner',
    address: 'Sunrise Apartments, Tower B',
    window: '10:00–11:00',
    message:
      'cant pick calls till 3, in meetings. after 6 is better. tower B east gate, reception can take it if im not there',
    facts: [
      {
        id: 'calls',
        kind: 'Call availability',
        label: 'No calls before 15:00',
        quote: 'cant pick calls till 3, in meetings',
        note: 'No calls before 15:00',
      },
      {
        id: 'entrance',
        kind: 'Entrance',
        label: 'Tower B · east gate',
        quote: 'tower B east gate',
        note: 'Tower B, east gate',
      },
      {
        id: 'receiver',
        kind: 'Permitted receiver',
        label: 'Reception may receive, only if the customer is absent',
        quote: 'reception can take it if im not there',
        note: 'If absent, reception may receive',
      },
      {
        id: 'window',
        kind: 'Delivery availability',
        label: 'Prefers delivery after 18:00',
        quote: 'after 6 is better',
        note: '',
        warning: 'Outside the 09:00–18:00 shift. Ask for a specific alternative.',
      },
    ],
  },
  {
    id: 'SR-143',
    name: 'Dev Mehta',
    area: 'Aundh',
    address: '12 Maple Lane',
    window: '11:00–12:00',
    message:
      'Use the west entrance and ring bell 2. My brother can take the parcel if I am at work.',
    facts: [
      {
        id: 'entrance',
        kind: 'Entrance',
        label: 'West entrance · ring bell 2',
        quote: 'Use the west entrance and ring bell 2',
        note: 'West entrance, ring bell 2',
      },
      {
        id: 'receiver',
        kind: 'Permitted receiver',
        label: 'Brother may receive, only if the customer is at work',
        quote: 'My brother can take the parcel if I am at work',
        note: 'If customer is at work, brother may receive',
      },
    ],
  },
  {
    id: 'SR-146',
    name: 'Mira Sen',
    area: 'Aundh',
    address: 'Lakeview Residences, C-4',
    window: '15:00–16:00',
    message:
      'Please WhatsApp instead of calling. Use the lakeside gate. The guard can receive it if I am out.',
    facts: [
      {
        id: 'contact',
        kind: 'Contact preference',
        label: 'WhatsApp instead of calling',
        quote: 'Please WhatsApp instead of calling',
        note: 'Contact through WhatsApp',
      },
      {
        id: 'entrance',
        kind: 'Entrance',
        label: 'Lakeside gate',
        quote: 'Use the lakeside gate',
        note: 'Use the lakeside gate',
      },
      {
        id: 'receiver',
        kind: 'Permitted receiver',
        label: 'Guard may receive, only if the customer is out',
        quote: 'The guard can receive it if I am out',
        note: 'If customer is out, guard may receive',
      },
    ],
  },
];
