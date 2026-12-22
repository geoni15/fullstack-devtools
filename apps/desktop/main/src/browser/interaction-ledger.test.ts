import { describe, expect, it } from 'vitest';
import type { PageElementRef } from './page-inventory';
import { InteractionLedger } from './interaction-ledger';

function element(key: string): PageElementRef {
  return {
    key,
    pageUrl: 'http://127.0.0.1/',
    selector: `#${key}`,
    kind: 'button',
    tag: 'button',
    text: key,
    role: 'button',
    ariaLabel: null,
    inputType: null,
    name: null,
    href: null,
    formAction: null,
    formMethod: null,
    formKey: null,
    formSelector: null,
    disabled: false,
    visible: true,
  };
}

describe('InteractionLedger', () => {
  it('conserva la identidad de cada ocurrencia al ordenar eventos tardíos', () => {
    const ledger = new InteractionLedger();
    ledger.record(element('later'), 'click', 200);
    ledger.record(element('earlier'), 'click', 100);

    const sorted = [...ledger.occurrenceList()].sort((left, right) => left.at - right.at);

    expect(sorted.map((occurrence) => occurrence.id)).toEqual(['interaction:2', 'interaction:1']);
  });

  it('reutiliza la identidad cuando agrupa eventos de entrada dentro de la ventana', () => {
    const ledger = new InteractionLedger();
    const target = element('query');
    ledger.record(target, 'input', 100);
    ledger.record(target, 'input', 250);

    expect(ledger.occurrenceList()).toHaveLength(1);
    expect(ledger.occurrenceList()[0]).toMatchObject({
      id: 'interaction:1',
      at: 250,
    });
  });
});
