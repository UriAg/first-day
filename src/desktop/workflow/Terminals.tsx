/** The terminals of the project's window, one in view. They are the workspace's: here they show. */
import { useState } from 'react';
import type { DevTerminal } from '../../simulators/workflow';
import { Terminal } from '../terminal/Terminal';
import './workflow.css';

export function Terminals({
  terminals,
  focused,
  onAdd,
}: {
  terminals: readonly DevTerminal[];
  /** The keyboard goes to it: the player asked for it. */
  focused: boolean;
  onAdd: () => void;
}) {
  const [at, setAt] = useState(0);
  const shown = Math.min(at, terminals.length - 1);
  return (
    <div className="terminals">
      <div className="terminals__screens">
        {terminals.map((terminal, i) => (
          <div key={keyOf(terminal)} className="terminals__one" hidden={i !== shown}>
            <OneTerminal terminal={terminal} focused={focused && i === shown} />
          </div>
        ))}
      </div>
      <div className="terminals__list" role="group" aria-label="Terminales">
        {terminals.length > 1 &&
          terminals.map((terminal, i) => (
            <button
              key={keyOf(terminal)}
              type="button"
              aria-pressed={i === shown}
              onClick={() => setAt(i)}
            >
              {terminal.runsDev ? 'dev' : 'bash'} {i + 1}
            </button>
          ))}
        <button
          type="button"
          aria-label="Otra terminal"
          title="Otra terminal"
          onClick={() => {
            onAdd();
            setAt(terminals.length);
          }}
        >
          +
        </button>
      </div>
    </div>
  );
}

function OneTerminal({ terminal, focused }: { terminal: DevTerminal; focused: boolean }) {
  // What was there when this view of it opened: the rest is written as it comes.
  const [banner] = useState(terminal.shown);
  return (
    <Terminal
      prompt={terminal.prompt}
      run={terminal.run}
      busy={terminal.busy}
      onInterrupt={terminal.interrupt}
      subscribe={terminal.subscribe}
      complete={terminal.complete}
      historyScope={terminal.historyScope}
      banner={banner}
      focused={focused}
    />
  );
}

const keys = new WeakMap<DevTerminal, number>();
let made = 0;
/** They have no name of their own. A new act brings others. */
function keyOf(terminal: DevTerminal): number {
  const known = keys.get(terminal);
  if (known !== undefined) return known;
  keys.set(terminal, ++made);
  return made;
}
