/**
 * What the characters say after «Guardar y probar» (script, section 1): first the table of the
 * mission, in its order, and then the ones of every act. Only the first that applies speaks, and
 * each one once per mission: with nothing new to say, a second save gets silence. With compiler
 * errors nobody writes.
 */
import type { ChatMessage, Ctx, Reaction } from '../../engine';
import { answered } from '../../engine';
import { nico } from './acts/people';
import type { LumenProjectEvent } from './events';
import { movedEntry, oldTestsThatFail } from './readings';
import type { SavedSummary, SolidWorld } from './world';

type SolidCtx = Ctx<SolidWorld, LumenProjectEvent>;
type SolidReaction = Reaction<SolidWorld, LumenProjectEvent>;

/** A row of the script's tables. */
export interface SaveReaction {
  id: string;
  /** Once per act, and then it leaves its turn to the next ones. Missing: once per mission. */
  once?: 'act';
  applies: (ctx: SolidCtx, saved: SavedSummary) => boolean;
  say: ChatMessage | ((ctx: SolidCtx) => ChatMessage);
}

/** The engine lets every reaction that matches speak: this leaves only the first of the list. */
export function oneVoice(reactions: readonly SaveReaction[]): SolidReaction[] {
  const isSpent = ({ id, once }: SaveReaction, { fired }: SolidCtx) =>
    once === 'act' && fired.includes(id);
  const first = (ctx: SolidCtx, saved: SavedSummary) =>
    reactions.find((one) => !isSpent(one, ctx) && one.applies(ctx, saved));
  return (
    reactions
      .map((reaction): SolidReaction => {
        const { id, once = 'mission', say } = reaction;
        return {
          id,
          once,
          when: (event, ctx) =>
            event.type === 'project.saved' &&
            event.errors.length === 0 &&
            first(ctx, event) === reaction,
          say: (ctx) => [typeof say === 'function' ? say(ctx) : say],
        };
      })
      // The engine asks them in turn, and marks at once the one that speaks. From the last to the
      // first, one that is spent by speaking cannot give its turn away in the same save.
      .reverse()
  );
}

/** The rows of every act, said by whoever gives the work in it. */
const everyAct = (says: (text: string) => ChatMessage): SaveReaction[] => [
  {
    id: 'escape-added',
    once: 'act',
    applies: (_, { escapes }) => escapes > 0,
    say: says(
      'Con eso el compilador deja de mirar esa línea. Si es a propósito, dale. Si es para que se calle, algo te quería decir.',
    ),
  },
  {
    id: 'old-test-broke',
    applies: ({ world }) => oldTestsThatFail(world).length > 0,
    say: ({ world }) =>
      says(
        `Se cayó un test que ya estaba: «${oldTestsThatFail(world)[0]?.name}». ¿Qué cambió para él?`,
      ),
  },
  {
    id: 'fixed-name',
    applies: ({ world }, { status }) => status === 'done' && movedEntry(world) !== null,
    say: ({ world }) =>
      says(
        `A \`${movedEntry(world)}\` la llama el resto de Lumen con ese nombre y esos datos. Adentro cambiá lo que quieras.`,
      ),
  },
  {
    id: 'endless-loop',
    applies: (_, { status }) => status !== 'done',
    say: says('Tu código no terminaba nunca y lo corté. ¿Hay algún bucle que no sale?'),
  },
];

/** The reactions of a mission: the rows of its table, and the ones of every act. */
export const afterSave = (own: readonly SaveReaction[] = [], says = nico): SolidReaction[] =>
  oneVoice([...own, ...everyAct(says)]);

/** In a mission that only asks a question: the player changed the code before answering it. */
export const editedEarly = (question: string, text: string): SaveReaction => ({
  id: 'edited-early',
  applies: (ctx, { touched }) =>
    touched.length > 0 && !answered<SolidWorld, LumenProjectEvent>(question)(ctx),
  say: nico(text),
});
