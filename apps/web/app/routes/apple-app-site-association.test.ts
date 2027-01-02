import { describe, expect, it } from 'vitest';

import { loader } from './apple-app-site-association';

describe('apple app site association', () => {
  it('hands invite links to the production app as JSON, and leaves public lists on the web', async () => {
    const response = loader();
    expect(response.headers.get('content-type')).toContain('application/json');
    const text = await response.text();
    expect(text).toContain('3QHJ2KN8AL.com.pontistudios.hakumi');
    expect(text).toContain('/share/invite/*');
    expect(text).not.toContain('/share/list');
  });
});
