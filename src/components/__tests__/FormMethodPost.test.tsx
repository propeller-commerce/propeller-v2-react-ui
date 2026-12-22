/**
 * Credential forms post, so a submit before hydration never puts the password or e-mail in the URL.
 */

import { describe, it, expect } from 'vitest';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import LoginForm from '../LoginForm';
import RegisterForm from '../RegisterForm';
import ForgotPassword from '../ForgotPassword';

const client = { execute: async () => ({ data: {} }), getConfig: () => ({ headers: {} }), updateConfig: () => {} } as never;

function formTags(html: string): string[] {
  return html.match(/<form[^>]*>/g) ?? [];
}

describe('password forms use method="post"', () => {
  it('LoginForm (default layout)', () => {
    const forms = formTags(renderToString(<LoginForm graphqlClient={client} />));
    expect(forms.length).toBeGreaterThan(0);
    forms.forEach((f) => expect(f).toContain('method="post"'));
  });

  it('LoginForm (compound layout)', () => {
    const forms = formTags(
      renderToString(
        <LoginForm graphqlClient={client}>
          <LoginForm.EmailField />
        </LoginForm>
      )
    );
    expect(forms.length).toBeGreaterThan(0);
    forms.forEach((f) => expect(f).toContain('method="post"'));
  });

  it('RegisterForm', () => {
    const forms = formTags(renderToString(<RegisterForm graphqlClient={client} showUserType="Customer" />));
    expect(forms.length).toBeGreaterThan(0);
    forms.forEach((f) => expect(f).toContain('method="post"'));
  });
});

describe('ForgotPassword uses method="post"', () => {
  it('keeps the e-mail address out of the URL', () => {
    const forms = formTags(renderToString(<ForgotPassword graphqlClient={client} />));
    expect(forms.length).toBeGreaterThan(0);
    forms.forEach((f) => expect(f).toContain('method="post"'));
  });
});
