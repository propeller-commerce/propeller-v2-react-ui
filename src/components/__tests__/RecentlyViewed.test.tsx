/**
 * RecentlyViewed — server render is empty; the strip only exists after mount.
 */

import { describe, it, expect } from 'vitest';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import RecentlyViewed from '../RecentlyViewed';

describe('RecentlyViewed — SSR', () => {
  it('renders nothing on the server', () => {
    const html = renderToString(<RecentlyViewed productId={1} labels={{ title: 'Laatst bekeken' }} />);
    expect(html).toBe('');
  });
});
