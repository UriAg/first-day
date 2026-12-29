/** A pull request of the story, for `PullRequestView`: its versions are prepared, and never change. */
import {
  costOf,
  PULL_REQUESTS,
  solution,
  type LumenProjectEvent,
  type PullRequestCard,
  type SolidChapter,
  type SolidWorld,
} from '../../chapters/solid';
import type { Company } from '../../companies';
import { context, missionsOf, optionsOf, type EngineState } from '../../engine';
import { diffProject } from '../../simulators/typescript/project';
import type { PullRequest, PullRequestResult, PullRequestViewProps } from '../project';

interface Prepared {
  pullRequest: PullRequest;
  result: PullRequestResult;
}

export function preparedPullRequest(card: PullRequestCard, company: Company): Prepared {
  const versions = PULL_REQUESTS[card.id];
  if (!versions) throw new Error(`There is no pull request ${card.id}`);
  const [from, merged, closed] = [versions.from, versions.merged, versions.closed].map(solution);
  const [onMerged, onClosed] = [versions.next.merged, versions.next.closed].map(solution);
  if (!from || !merged || !closed || !onMerged || !onClosed) throw new Error(card.id);
  const author = company.people[card.author];
  const price = (before: typeof from, after: typeof from) => {
    const { files, places, added, touched } = costOf(before, after);
    return { files, places, lines: added + touched };
  };
  return {
    pullRequest: {
      number: card.number,
      title: card.title,
      author: { name: author?.name ?? card.author, ...(author ? { color: author.color } : {}) },
      description: card.description,
      diff: diffProject(from, merged),
    },
    result: {
      request: card.request,
      merged: diffProject(merged, onMerged),
      closed: diffProject(closed, onClosed),
      cost: { merged: price(merged, onMerged), closed: price(closed, onClosed) },
      ...(card.outcome ? { outcome: card.outcome } : {}),
      ...(card.conclusion ? { conclusion: card.conclusion } : {}),
    },
  };
}

/** Where the player is in it: the engine has the prediction, and the world the decision. */
export function stageOf(
  card: PullRequestCard,
  chapter: SolidChapter,
  state: EngineState<SolidWorld, LumenProjectEvent>,
  world: SolidWorld,
): Pick<PullRequestViewProps, 'question' | 'stage' | 'prediction' | 'decision'> {
  const act = chapter.acts[state.act];
  const question = (act ? missionsOf(act) : [])
    .flatMap((mission) => mission.questions ?? [])
    .find(({ id }) => id === card.question);
  const options = question ? optionsOf(question, context(state, world)) : [];
  const prediction = state.answers[card.question];
  const decided = world.pullRequests[card.id];
  const decision = decided === 'merged' || decided === 'closed' ? decided : undefined;
  return {
    question: {
      text: question?.ask.at(-1)?.text ?? '',
      options: options.map(({ id, text }) => ({ id, text })),
    },
    stage: decision ? 'result' : prediction === undefined ? 'predict' : 'decide',
    ...(prediction === undefined ? {} : { prediction }),
    ...(decision ? { decision } : {}),
  };
}
