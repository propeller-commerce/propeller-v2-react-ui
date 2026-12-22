// @vitest-environment happy-dom
/**
 * GridFilters — the stock quantity stops at 99999 (the API's stock filter is a
 * GraphQL Int), and the clearSignal reset runs on the pulse only and keeps the
 * parent's active selection: price bounds arriving after mount used to wipe a
 * ticked filter and the stock filter.
 */

import { describe, it, expect, afterEach } from 'vitest';
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { AttributeFilter } from '@propeller-commerce/propeller-sdk-v2';
import GridFilters, { type GridFiltersProps } from '../GridFilters';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const COLOR = [
  {
    id: 'color',
    attributeDescription: { id: 'color', name: 'COLOR', descriptions: [{ language: 'NL', value: 'Kleur' }], type: 'TEXT' },
    type: 'TEXT',
    textFilters: [{ value: 'red', count: 2, countTotal: 2, countActive: 2, isSelected: true }],
  },
] as unknown as AttributeFilter[];

let root: Root | undefined;
let host: HTMLElement | undefined;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = undefined;
  host = undefined;
});

function render(props: Partial<GridFiltersProps>): void {
  if (!host) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  }
  act(() =>
    root!.render(
      <GridFilters filters={COLOR} collapsed={false} showAvailabilityFilter onFilterChange={() => {}} {...props} />
    )
  );
}

const pressed = () =>
  [...host!.querySelectorAll('.propeller-grid-filters__availability-option')]
    .filter((b) => b.getAttribute('aria-pressed') === 'true')
    .map((b) => b.textContent?.trim());
const quantityInput = () => host!.querySelector('.propeller-grid-filters__availability-quantity-input') as HTMLInputElement;
const ticked = () => (host!.querySelector('.propeller-grid-filters__checkbox') as HTMLInputElement).checked;

describe('GridFilters stock quantity and clearSignal', () => {
  it('clamps a typed quantity to 99999 and disables + there', () => {
    const changes: Array<[string, number]> = [];
    render({ activeAvailability: 'in-stock', activeMinStock: 5, onAvailabilityChange: (sel, n) => changes.push([sel, n]) });
    const input = quantityInput();
    expect(input.getAttribute('max')).toBe('99999');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => input.focus());
    act(() => {
      setter.call(input, '9999999999');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => input.blur());
    expect(changes).toEqual([['in-stock', 99999]]);
    expect(quantityInput().value).toBe('99999');
    expect((host!.querySelector('.propeller-grid-filters__quantity-increase') as HTMLButtonElement).disabled).toBe(true);
  });

  it('keeps the active filters when the price bounds arrive after mount', () => {
    const base = { clearSignal: 0, activeTextFilters: { COLOR: ['red'] }, activeAvailability: 'in-stock' as const, activeMinStock: 5 };
    render(base);
    render({ ...base, priceMin: 10, priceMax: 500 });
    expect(pressed()).toEqual(['In stock']);
    expect(quantityInput().value).toBe('5');
    expect(ticked()).toBe(true);
  });

  it('keeps an unchanged stock filter across a clearSignal pulse', () => {
    const base = { activeAvailability: 'in-stock' as const, activeMinStock: 5 };
    render({ ...base, clearSignal: 0 });
    render({ ...base, clearSignal: 1 });
    expect(pressed()).toEqual(['In stock']);
    render({ activeAvailability: 'all', clearSignal: 2 });
    expect(pressed()).toEqual(['All products']);
  });
});
