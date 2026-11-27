import { windowLabel } from '../../lib/api';
import type { Delivery } from '../../types/delivery';
import { STAGES, stageOf } from './stages';

/** Deliveries as rows grouped by stage, like a list view. */
export default function ListView({
  deliveries,
  onOpen,
}: {
  deliveries: Delivery[];
  onOpen: (id: string) => void;
}) {
  return (
    <div className="table-wrap">
      <table className="list">
        <thead>
          <tr>
            <th>Window</th>
            <th>Ref</th>
            <th>Customer</th>
            <th>Area</th>
            <th>Driver</th>
            <th>Driver’s note</th>
          </tr>
        </thead>
        {STAGES.map((stage) => {
          const rows = deliveries.filter((d) => stageOf(d) === stage.id);
          if (!rows.length) return null;
          return (
            <tbody key={stage.id}>
              <tr className="group-row">
                <th colSpan={6} scope="rowgroup">
                  {stage.label} <span>({rows.length})</span>
                </th>
              </tr>
              {rows.map((d) => (
                <tr
                  key={d.id}
                  tabIndex={0}
                  onClick={() => onOpen(d.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onOpen(d.id);
                  }}
                >
                  <td className="num">
                    {d.accepted_start === null
                      ? 'Any time'
                      : windowLabel(d.accepted_start, d.accepted_end)}
                  </td>
                  <td>{d.reference}</td>
                  <td>
                    <strong>{d.customer_name}</strong>
                    {d.late && <span className="pill bad"> Running late</span>}
                  </td>
                  <td>
                    {d.neighborhood}, {d.driver.city}
                  </td>
                  <td>{d.driver.name}</td>
                  <td className="note-cell">{d.driver_note || '—'}</td>
                </tr>
              ))}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}
