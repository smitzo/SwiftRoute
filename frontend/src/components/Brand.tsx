import { Package } from 'lucide-react';

export default function Brand({ light = false }: { light?: boolean }) {
  return (
    <a className={`brand ${light ? 'brand-light' : ''}`} href="/" aria-label="SwiftRoute home">
      <span className="brand-mark">
        <Package size={23} strokeWidth={1.8} />
      </span>
      <span>
        SwiftRoute<small>DELIVERY COORDINATION</small>
      </span>
    </a>
  );
}
