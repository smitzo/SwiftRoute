export type FactKind =
  | 'delivery_window'
  | 'call_availability'
  | 'entrance'
  | 'receiver'
  | 'contact_preference'
  | 'question';
export type FactValue = {
  label: string;
  start_minute?: number | null;
  end_minute?: number | null;
  service_date?: string | null;
  mode?: string | null;
  receiver?: string | null;
  condition?: string | null;
};
export type Fact = {
  id: string;
  message_id: string;
  kind: FactKind;
  value: FactValue;
  quote: string;
  flags: string[];
  state: string;
  origin: string;
};
export type Driver = {
  id?: string;
  name: string;
  city: string;
  shift_start: number;
  shift_end: number;
};
export type DriverLink = Driver & { id: string; token: string; email?: string | null };
export type Window = { start_minute: number; end_minute: number };
export type WindowRequest = Window & { id: string; state: string };
export type Delivery = {
  id: string;
  reference: string;
  customer_name: string;
  address: string;
  neighborhood: string;
  status: string;
  planned_start: number | null;
  planned_end: number | null;
  accepted_start: number | null;
  accepted_end: number | null;
  position: number;
  service_date: string;
  timezone: string;
  driver: Driver;
  confirmed_facts: Fact[];
  driver_note: string;
  clarification: string | null;
  offered_windows: Window[];
  window_requests: WindowRequest[];
  pending?: boolean;
  late?: boolean;
  progress?: Progress;
  stage?: Stage;
  note_lines?: NoteLine[];
};
export type Progress = { total: number; delivered: number; stop: number | null; ahead: number };
export type Stage = 'no_reply' | 'to_approve' | 'waiting_customer' | 'ready' | 'delivered';
export type NoteLine = { id: string; text: string; fact_id: string | null };
export type Message = {
  id: string;
  text: string;
  source: string;
  received_at: string;
  original_sent_at: string | null;
  ai_state: string;
  ai_detail: string | null;
  handled_at?: string | null;
  retryable?: boolean;
};
export type Case = {
  delivery: Delivery;
  messages: Message[];
  facts: Fact[];
  customer_token: string;
};
export type Stops = {
  driver_token?: string | null;
  staff_name?: string | null;
  demo_clock?: string | null;
  // Set when the office belongs to a signed-in email; empty for the one-click demo.
  owner_email?: string | null;
  drivers?: DriverLink[];
  service_date: string;
  timezone: string;
  driver: Driver | null;
  stops: Delivery[];
  completed: Delivery[];
};
export type Example = {
  run_id: string;
  staff_token: string;
  driver_token?: string;
  name?: string | null;
  role?: string | null;
  customer_links: { delivery_id: string; reference: string; token: string }[];
};
export type Health = { status: string; synthetic_data: boolean; ai_configured: boolean };
export type CaseEvent = {
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  created_at: string;
};
export type DriverStop = {
  id: string;
  reference: string;
  customer_name: string;
  address: string;
  neighborhood: string;
  accepted_start: number | null;
  accepted_end: number | null;
  driver_note: string;
  status: string;
  position: number;
  late?: boolean;
};
export type DriverRoute = {
  service_date: string;
  timezone: string;
  driver: Driver;
  stops: DriverStop[];
  completed: DriverStop[];
};
export type AccountSession = { token: string; email: string; name: string };
export type AccountRoute = {
  date: string;
  office: string | null;
  city: string;
  shift_start: number;
  shift_end: number;
  stops: number;
  delivered: number;
  token: string;
};
export type AccountDelivery = {
  reference: string;
  date: string;
  address: string;
  neighborhood: string;
  status: string;
  late: boolean;
  accepted_start: number | null;
  accepted_end: number | null;
  driver: string;
  office: string | null;
  token: string;
};
export type AccountOverview = {
  email: string;
  name: string;
  today: string;
  offices: { date: string; deliveries: number }[];
  routes: AccountRoute[];
  deliveries: AccountDelivery[];
};
export type AttentionCategory =
  'would_fail' | 'decide' | 'add_note' | 'waiting' | 'reading' | 'nothing';
export type AttentionAction = {
  kind:
    | 'offer_times'
    | 'accept_window'
    | 'keep_slot'
    | 'add_notes'
    | 'accept_request'
    | 'mark_read'
    | 'open';
  label: string;
  fact_id?: string;
  fact_ids?: string[];
  note_ids?: string[];
  request_id?: string;
  message_id?: string;
};
export type AttentionItem = {
  delivery_id: string;
  reference: string;
  customer_name: string;
  slot: { start: number | null; end: number | null };
  driver: { name: string; shift_start: number; shift_end: number };
  category: AttentionCategory;
  headline: string;
  check: string | null;
  note: string | null;
  action: AttentionAction | null;
  secondary: AttentionAction | null;
  message: { id: string; text: string; ai_state: string } | null;
  suggestions: { id: string; kind: string; label: string; quote: string; flags: string[] }[];
};
export type Attention = {
  summary: Record<AttentionCategory, number> & { replies: number; read_by_ai: number };
  items: AttentionItem[];
};
