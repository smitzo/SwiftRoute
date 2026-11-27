import { MessageSquare } from 'lucide-react';

export default function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <MessageSquare size={28} strokeWidth={1.5} />
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}
