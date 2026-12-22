// @vitest-environment happy-dom
/**
 * PurchaseAuthorizationConfigurator — per-row "Create login" / "Remove login" (PWP-1106).
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { PurchaseRole, type Contact } from '@propeller-commerce/propeller-sdk-v2';
import PurchaseAuthorizationConfigurator from '../PurchaseAuthorizationConfigurator';

const { loads } = vi.hoisted(() => ({ loads: { count: 0 } }));

const MANAGER = 1;
const contacts = [
  { contactId: MANAGER, firstName: 'Manager', email: 'm@shop.test', login: 'm@shop.test' },
  { contactId: 2, firstName: 'NoLogin', email: 'two@shop.test', login: null },
  { contactId: 3, firstName: 'HasLogin', email: 'three@shop.test', login: 'three@shop.test' },
];

vi.mock('@propeller-commerce/propeller-v2-core-ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@propeller-commerce/propeller-v2-core-ui')>();
  return {
    ...actual,
    createServices: () => ({
      company: {
        getCompany: async () => {
          loads.count++;
          return { companyId: 37, name: 'Shop', contacts: { items: contacts, pages: 1 } };
        },
      },
    }),
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const manager = {
  contactId: MANAGER,
  purchaseAuthorizationConfigs: {
    items: [{ purchaseRole: PurchaseRole.AUTHORIZATION_MANAGER, company: { companyId: 37 } }],
  },
} as unknown as Contact;

let root: Root | undefined;
let host: HTMLElement | undefined;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  loads.count = 0;
});

async function flush(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function render(props: Record<string, unknown>): Promise<HTMLElement> {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <PurchaseAuthorizationConfigurator graphqlClient={{} as never} user={manager} companyId={37} {...props} />,
    ),
  );
  await flush();
  return host;
}

const row = (el: HTMLElement, name: string): HTMLElement =>
  [...el.querySelectorAll('tbody tr')].find((tr) => tr.textContent?.includes(name)) as HTMLElement;
const button = (el: HTMLElement, text: string): HTMLButtonElement | undefined =>
  [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as HTMLButtonElement | undefined;

describe('PurchaseAuthorizationConfigurator contact logins', () => {
  it('shows no login actions unless the app wires them', async () => {
    const el = await render({});
    expect(button(el, 'Create login')).toBeUndefined();
    expect(button(el, 'Remove login')).toBeUndefined();
  });

  it('offers Create login only to contacts without one, and Remove login never on the manager row', async () => {
    const el = await render({ onContactLoginCreate: vi.fn(), onContactLoginDelete: vi.fn() });
    expect(button(row(el, 'NoLogin'), 'Create login')).toBeDefined();
    expect(button(row(el, 'NoLogin'), 'Remove login')).toBeUndefined();
    expect(button(row(el, 'HasLogin'), 'Remove login')).toBeDefined();
    expect(button(row(el, 'HasLogin'), 'Create login')).toBeUndefined();
    expect(button(row(el, 'Manager'), 'Remove login')).toBeUndefined();
    expect(button(row(el, 'Manager'), 'Create login')).toBeUndefined();
  });

  it('creates a login, reloads the contacts and says so', async () => {
    const create = vi.fn(async () => undefined);
    const el = await render({ onContactLoginCreate: create });
    const before = loads.count;
    act(() => button(row(el, 'NoLogin'), 'Create login')!.click());
    await flush();
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ contactId: 2 }));
    expect(loads.count).toBe(before + 1);
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Login created');
  });

  it('removes a login only after confirmation', async () => {
    const remove = vi.fn(async () => undefined);
    const el = await render({ onContactLoginDelete: remove });
    act(() => button(row(el, 'HasLogin'), 'Remove login')!.click());
    expect(remove).not.toHaveBeenCalled();
    // Cancel goes back without removing.
    act(() => button(row(el, 'HasLogin'), 'Cancel')!.click());
    expect(button(row(el, 'HasLogin'), 'Remove login')).toBeDefined();
    act(() => button(row(el, 'HasLogin'), 'Remove login')!.click());
    act(() => button(row(el, 'HasLogin'), 'Remove')!.click());
    await flush();
    expect(remove).toHaveBeenCalledWith(expect.objectContaining({ contactId: 3 }));
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Login removed');
  });

  it('says so when the login was made but the set-password mail was not sent, and still reloads', async () => {
    const el = await render({ onContactLoginCreate: async () => ({ mailSent: false }) });
    const before = loads.count;
    act(() => button(row(el, 'NoLogin'), 'Create login')!.click());
    await flush();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('could not be sent');
    expect(el.querySelector('[role="status"]')).toBeNull();
    expect(loads.count).toBe(before + 1);
  });

  it('shows an error when the app handler rejects, and does not reload', async () => {
    const el = await render({
      onContactLoginCreate: async () => {
        throw new Error('403');
      },
      labels: { loginActionFailed: 'Mislukt' },
    });
    const before = loads.count;
    act(() => button(row(el, 'NoLogin'), 'Create login')!.click());
    await flush();
    expect(el.querySelector('[role="alert"]')?.textContent).toBe('Mislukt');
    expect(loads.count).toBe(before);
  });
});
