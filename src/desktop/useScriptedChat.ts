import { useEffect, useRef, useState } from 'react';
import { formatTime } from './clock';
import { useSimClock } from './simClock';

export interface ScriptStep {
  text: string;
  /** 'start': runs on load. 'chatOpened': waits for the user to open the chat. */
  trigger: 'start' | 'chatOpened';
  delayMs: number;
  typingMs: number;
}

export interface DeliveredMessage {
  text: string;
  time: string;
}

/**
 * Plays scripted messages with their "typing…" indicator. Provisional: in B3 the mission
 * engine decides which messages arrive and when.
 */
export function useScriptedChat(
  script: ScriptStep[],
  chatOpened: boolean,
  onDeliver: (message: DeliveredMessage, index: number) => void,
) {
  const clock = useSimClock();
  const [delivered, setDelivered] = useState<DeliveredMessage[]>([]);
  const [typing, setTyping] = useState(false);
  const onDeliverRef = useRef(onDeliver);
  useEffect(() => {
    onDeliverRef.current = onDeliver;
  }, [onDeliver]);

  const index = delivered.length;
  const next = script[index];
  const ready = next !== undefined && (next.trigger === 'start' || chatOpened);

  useEffect(() => {
    if (!next || !ready) return;
    const typingTimer =
      next.typingMs > 0 ? setTimeout(() => setTyping(true), next.delayMs) : undefined;
    const sendTimer = setTimeout(() => {
      const message = { text: next.text, time: formatTime(new Date(clock.now())) };
      setTyping(false);
      setDelivered((prev) => [...prev, message]);
      onDeliverRef.current(message, index);
    }, next.delayMs + next.typingMs);
    return () => {
      clearTimeout(typingTimer);
      clearTimeout(sendTimer);
    };
  }, [next, ready, index, clock]);

  return { delivered, typing };
}
