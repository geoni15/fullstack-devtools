export type SequenceTone = 'normal' | 'ok' | 'error';

export interface SequenceStep {
  at: number | null;
  tag: string;
  text: string;
  tone: SequenceTone;
  file?: string | null;
  line?: number | null;
  endLine?: number | null;
}

export function sortSequenceSteps(steps: SequenceStep[]): SequenceStep[] {
  return steps.sort((left, right) => {
    if (left.at === null) return right.at === null ? 0 : 1;
    if (right.at === null) return -1;
    return left.at - right.at;
  });
}
