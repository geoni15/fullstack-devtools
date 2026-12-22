import { describe, expect, it } from 'vitest';
import { sortSequenceSteps, type SequenceStep } from './sequence';

function step(at: number | null, tag: string): SequenceStep {
  return { at, tag, text: tag, tone: 'normal' };
}

describe('sortSequenceSteps', () => {
  it('ordena por hora y deja los pasos sin hora al final', () => {
    const steps = [step(null, 'sin hora'), step(20, 'tarde'), step(10, 'temprano')];
    expect(sortSequenceSteps(steps).map((entry) => entry.tag)).toEqual([
      'temprano',
      'tarde',
      'sin hora',
    ]);
  });

  it('preserva el orden relativo de horas iguales y pasos sin hora', () => {
    const steps = [step(10, 'a'), step(null, 'b'), step(10, 'c'), step(null, 'd')];
    expect(sortSequenceSteps(steps).map((entry) => entry.tag)).toEqual(['a', 'c', 'b', 'd']);
  });

  it('ordena en el mismo arreglo y conserva ubicaciones y tonos', () => {
    const late: SequenceStep = {
      at: 2,
      tag: 'SQL',
      text: 'SELECT',
      tone: 'ok',
      file: 'src/app.ts',
      line: 4,
      endLine: 5,
    };
    const steps = [late, step(1, 'HTTP')];
    expect(sortSequenceSteps(steps)[1]).toBe(late);
  });
});
