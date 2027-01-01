import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const folder = new URL('../.github/workflows/', import.meta.url);
const ci = readFileSync(new URL('ci.yml', folder), 'utf8');
const deploy = ci.slice(ci.search(/^ {2}deploy:$/m));

describe('the Cloudflare token in CI', () => {
  it('belongs to one step of the deploy job, in the environment limited to main', () => {
    expect(deploy).toMatch(/^ {4}environment: production$/m);
    const steps = deploy.split(/^ {6}- /m).filter((step) => step.includes('secrets.CLOUDFLARE_API_TOKEN'));
    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatch(/^run: npm run deploy$/m);
  });

  it('is named nowhere else', () => {
    const uses = readdirSync(folder).flatMap((file) =>
      readFileSync(new URL(file, folder), 'utf8').match(/secrets\.CLOUDFLARE_API_TOKEN/g) ?? []);
    expect(uses).toHaveLength(1);
  });
});
