import { useEffect, useRef, useState } from 'react';
import { formatTime } from './reloj';

export interface ScriptStep {
  text: string;
  /** 'start': corre al cargar. 'chatOpened': espera a que el usuario abra el chat. */
  trigger: 'start' | 'chatOpened';
  delayMs: number;
  typingMs: number;
}

export interface DeliveredMessage {
  text: string;
  time: string;
}

/**
 * Reproduce mensajes guionados con su "escribiendo…". Es provisorio: en B3 el motor de
 * misiones decide qué mensajes llegan y cuándo.
 */
export function useScriptedChat(
  script: ScriptStep[],
  chatOpened: boolean,
  onDeliver: (message: DeliveredMessage, index: number) => void,
) {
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
      const message = { text: next.text, time: formatTime(new Date()) };
      setTyping(false);
      setDelivered((prev) => [...prev, message]);
      onDeliverRef.current(message, index);
    }, next.delayMs + next.typingMs);
    return () => {
      clearTimeout(typingTimer);
      clearTimeout(sendTimer);
    };
  }, [next, ready, index]);

  return { delivered, typing };
}
