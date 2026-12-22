/**
 * QuoteActions — an over-limit purchaser cannot accept a quote above their limit, and sees why.
 */

import { describe, it, expect } from 'vitest';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import QuoteActions from '../QuoteActions';

const client = { execute: async () => ({ data: {} }), getConfig: () => ({ headers: {} }), updateConfig: () => {} } as never;
const purchaser = {
  contactId: 5,
  company: { companyId: 11 },
  purchaseAuthorizationConfigs: { items: [{ purchaseRole: 'PURCHASER', authorizationLimit: 500, company: { companyId: 11 } }] },
} as never;
const quote = (net: number) => ({ id: 9, companyId: 11, status: 'QUOTATION', total: { net, gross: net } }) as never;

const render = (user: unknown, net: number) =>
  renderToString(<QuoteActions graphqlClient={client} user={user as never} quote={quote(net)} />);

describe('QuoteActions and the purchase-authorization limit', () => {
  it('replaces the accept action with a message above the limit', () => {
    const html = render(purchaser, 600);
    expect(html).toContain('propeller-quote-actions__over-limit');
    expect(html).not.toContain('propeller-quote-actions__submit');
  });

  it('offers the accept action within the limit and for unlimited contacts', () => {
    expect(render(purchaser, 400)).toContain('propeller-quote-actions__submit');
    expect(render({ contactId: 6, company: { companyId: 11 } }, 9999)).toContain('propeller-quote-actions__submit');
  });

  it('measures as the server: no company means the default company, no total means over', () => {
    const renderQuote = (user: unknown, q: object, companyId?: number) =>
      renderToString(<QuoteActions graphqlClient={client} user={user as never} quote={{ id: 9, status: 'QUOTATION', ...q } as never} companyId={companyId} />);
    expect(renderQuote(purchaser, { total: { net: 600 } }, 12)).toContain('propeller-quote-actions__over-limit');
    expect(renderQuote(purchaser, { total: { net: 400 } })).toContain('propeller-quote-actions__submit');
    expect(renderQuote(purchaser, { companyId: 11 })).toContain('propeller-quote-actions__over-limit');
    expect(renderQuote(purchaser, { companyId: 11, total: { net: null } })).toContain('propeller-quote-actions__over-limit');
    expect(renderQuote({ contactId: 6, company: { companyId: 11 } }, { companyId: 11 })).toContain('propeller-quote-actions__submit');
  });
});
