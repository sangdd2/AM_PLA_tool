// Segmented VE / UA / DEV switch. Reads and writes the studio role via role.js.
import { useEffect, useState } from 'preact/hooks';
import { ROLES, getRole, setRole, onRole } from './role.js';

export function RoleSwitch() {
  const [role, setR] = useState(getRole);
  useEffect(() => onRole(setR), []);
  return (
    <div class="seg sm" role="group" aria-label="Role">
      {ROLES.map((r) => (
        <button key={r} type="button" class={r === role ? 'on' : ''} aria-pressed={r === role} onClick={() => setRole(r)}>{r}</button>
      ))}
    </div>
  );
}
