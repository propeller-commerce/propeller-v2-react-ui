// @vitest-environment happy-dom
/** GridFilters — the search field of a filter group with many options (`optionSearchThreshold`). */

import { describe, it, expect, afterEach } from 'vitest';
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { AttributeFilter } from '@propeller-commerce/propeller-sdk-v2';
import type { GridFiltersProps } from '../GridFilters';
import GridFiltersPanel from '../GridFiltersPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const facet = (name: string, values: string[], count = 2) =>
  ({
    id: name,
    attributeDescription: { id: name, name, descriptions: [{ language: 'EN', value: name }], type: 'TEXT' },
    type: 'TEXT',
    textFilters: values.map((value) => ({ value, count, countTotal: count, countActive: count, isSelected: false })),
  }) as unknown as AttributeFilter;

const PLATFORMS = ['MiSeq System, MiniSeq System', 'NextSeq 2000 System, NextSeq 1000 System', 'NextSeq 550 System', 'Système Hélène'];

let root: Root | undefined;
let host: HTMLElement | undefined;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = undefined;
  host = undefined;
});

// Through the panel, which hosts use: it has to pass the prop on.
function render(props: Partial<GridFiltersProps> = {}): void {
  if (!host) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  }
  act(() =>
    root!.render(
      <GridFiltersPanel
        filters={[facet('PLATFORM', PLATFORMS)]}
        collapsed={false}
        language="EN"
        optionSearchThreshold={3}
        onFilterChange={() => {}}
        {...props}
      />
    )
  );
}

const field = () => host!.querySelector('.propeller-grid-filters__search-input') as HTMLInputElement | null;
const options = () =>
  [...host!.querySelectorAll('.propeller-grid-filters__option-label')].map((l) => l.firstChild!.textContent!.trim());
const empty = () => host!.querySelector('.propeller-grid-filters__search-empty')?.textContent?.trim();

function type(text: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(field(), text);
    field()!.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('GridFilters option search', () => {
  it('shows the field only with the prop, and only above the threshold', () => {
    render({ optionSearchThreshold: undefined });
    expect(field()).toBeNull();
    render({ optionSearchThreshold: 4 });
    expect(field()).toBeNull();
    render({ optionSearchThreshold: 3 });
    expect(field()!.getAttribute('aria-label')).toBe('Search options');
    expect(options()).toEqual(PLATFORMS);
  });

  it('matches every word in any order, ignoring case and accents', () => {
    render();
    type('2000 nextseq');
    expect(options()).toEqual(['NextSeq 2000 System, NextSeq 1000 System']);
    type(' systeme helene ');
    expect(options()).toEqual(['Système Hélène']);
    expect(empty()).toBeUndefined();
  });

  it('says when nothing matches, and keeps a ticked option visible', () => {
    render({ activeTextFilters: { PLATFORM: ['NextSeq 550 System'] }, labels: { noOptionsMatch: 'Geen resultaten' } });
    type('novaseq');
    expect(options()).toEqual(['NextSeq 550 System']);
    expect(empty()).toBe('Geen resultaten');
  });

  it('keeps the text per group when new counts arrive', () => {
    render({ filters: [facet('PLATFORM', PLATFORMS), facet('KIT', ['a', 'b', 'c', 'd'])] });
    type('miniseq');
    render({ filters: [facet('PLATFORM', PLATFORMS, 1), facet('KIT', ['a', 'b', 'c', 'd'], 1)] });
    expect(field()!.value).toBe('miniseq');
    expect(options()).toEqual([PLATFORMS[0], 'a', 'b', 'c', 'd']);
  });

  it('shows every option once the group is too small for the field', () => {
    render();
    type('miniseq');
    render({ filters: [facet('PLATFORM', PLATFORMS.slice(0, 3))] });
    expect(field()).toBeNull();
    expect(options()).toEqual(PLATFORMS.slice(0, 3));
  });

  it('empties the field on clearSignal', () => {
    render({ clearSignal: 0 });
    type('miniseq');
    render({ clearSignal: 1 });
    expect(field()!.value).toBe('');
    expect(options()).toEqual(PLATFORMS);
  });
});
