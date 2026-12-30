import { useEffect, useLayoutEffect, useRef } from 'react';
import type { EditorSession, Range } from './editorSession';
import type { Problem } from './types';

interface CodeEditorProps {
  session: EditorSession;
  path: string;
  text: string;
  problems: readonly Problem[];
  /** A place to show. Each new object is a new request. */
  range: Range | null;
  hidden: boolean;
  readOnly?: boolean;
}

/** The place where the session draws the visible file. */
export function CodeEditor({
  session,
  path,
  text,
  problems,
  range,
  hidden,
  readOnly = false,
}: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  // In this order: the view, its file, its problems, and the place to show.
  useLayoutEffect(() => {
    if (!host.current) return;
    session.mount(host.current);
    return () => {
      session.unmount();
    };
  }, [session]);
  useLayoutEffect(() => {
    session.open(path, text, readOnly);
  }, [session, path, text, readOnly]);
  useEffect(() => {
    session.mark(problems);
  }, [session, path, problems]);
  useEffect(() => {
    if (!hidden) session.measure();
  }, [session, hidden]);
  useEffect(() => {
    if (range) session.reveal(range);
  }, [session, range]);
  return <div ref={host} className="project-editor" hidden={hidden} />;
}
