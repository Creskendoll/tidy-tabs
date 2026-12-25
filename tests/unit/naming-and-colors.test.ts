import { describe, expect, it } from 'vitest';
import {
  applyTldDisambiguation,
  formatGroupName,
  getTldCollidingDomains,
} from '../../src/shared/naming';
import { assignGroupColor, fnv1a32 } from '../../src/shared/colors';
import { planDomainGroups } from '../../src/shared/strategies/domain';
import { CHROME_GROUP_COLORS } from '../../src/shared/types';

describe('tokenized naming formatter', () => {
  it('formats subdirectory default template for path and root groups', () => {
    expect(
      formatGroupName(
        '{domain}{sep}{pathSegment}',
        { domain: 'Example', pathSegment: 'Foo' },
        ' • ',
      ),
    ).toBe('Example • Foo');
    expect(
      formatGroupName('{domain}{sep}{pathSegment}', { domain: 'Asd', pathSegment: '' }, ' • '),
    ).toBe('Asd');
  });

  it('interpolates all seven tokens', () => {
    const result = formatGroupName(
      '{subdomain}{sep}{domain}{sep}{pathSegment}{sep}{tld}{sep}{category}{sep}{count}',
      {
        domain: 'Example',
        tld: 'co.uk',
        subdomain: 'docs',
        pathSegment: 'Api',
        category: 'Development',
        count: 3,
      },
      ' • ',
    );
    expect(result).toBe('docs • Example • Api • co.uk • Development • 3');
  });

  it('formats custom templates with count and TLD', () => {
    expect(
      formatGroupName(
        '{domain}.{tld} ({count})',
        { domain: 'Example', tld: 'de', count: 3 },
        ' • ',
      ),
    ).toBe('Example.de (3)');
  });

  it('cleans leading, trailing, consecutive, and empty-adjacent separators', () => {
    expect(
      formatGroupName(
        '{subdomain}{sep}{domain}{sep}{pathSegment}',
        { subdomain: '', domain: 'Example', pathSegment: '' },
        ' • ',
      ),
    ).toBe('Example');
    expect(
      formatGroupName('{sep}{domain}{sep}{sep}{tld}{sep}', { domain: 'Example', tld: 'de' }, ' • '),
    ).toBe('Example • de');
    expect(formatGroupName('{sep}{pathSegment}{sep}', { pathSegment: 'Foo' }, ' • ')).toBe('Foo');
  });

  it('leaves unknown tokens verbatim without throwing', () => {
    expect(
      formatGroupName(
        '{domain}-{unknown}-{pathSegment}',
        { domain: 'Example', pathSegment: '' },
        ' • ',
      ),
    ).toBe('Example-{unknown}-');
  });

  it('appends TLD only to colliding domain labels when template omits {tld}', () => {
    const colliding = getTldCollidingDomains([
      { domain: 'Example', tld: 'com' },
      { domain: 'Example', tld: 'de' },
      { domain: 'Asd', tld: 'com' },
    ]);
    expect([...colliding]).toEqual(['example']);
    expect(applyTldDisambiguation('Example', 'com', '{domain}', colliding)).toBe('Example.com');
    expect(applyTldDisambiguation('Example', 'de', '{domain}', colliding)).toBe('Example.de');
    expect(applyTldDisambiguation('Asd', 'com', '{domain}', colliding)).toBe('Asd');
    expect(applyTldDisambiguation('Example', 'de', '{domain}.{tld}', colliding)).toBe('Example');
  });

  it('integrates collision disambiguation with domain plans', () => {
    const plan = planDomainGroups(
      [
        { tabId: 1, url: 'https://example.com/a' },
        { tabId: 2, url: 'https://example.com/b' },
        { tabId: 3, url: 'https://example.de/a' },
        { tabId: 4, url: 'https://example.de/b' },
        { tabId: 5, url: 'https://asd.com/a' },
        { tabId: 6, url: 'https://asd.com/b' },
      ],
      { minTabsPerGroup: 2, respectSubdomains: false },
    );
    expect(plan.groups.find((group) => group.groupKey === 'domain:example.com')?.title).toBe(
      'Example.com',
    );
    expect(plan.groups.find((group) => group.groupKey === 'domain:example.de')?.title).toBe(
      'Example.de',
    );
    expect(plan.groups.find((group) => group.groupKey === 'domain:asd.com')?.title).toBe('Asd');
  });
});

describe('Chrome 9-color assignment', () => {
  it('assigns deterministic FNV-1a mod 9 colors consistently across calls', () => {
    const first = assignGroupColor('domain:example.de', 'deterministic');
    for (let run = 0; run < 5; run += 1) {
      expect(assignGroupColor('domain:example.de', 'deterministic')).toBe(first);
    }
    expect(CHROME_GROUP_COLORS).toContain(first);
    expect(fnv1a32('domain:example.de') % CHROME_GROUP_COLORS.length).toBeGreaterThanOrEqual(0);
  });

  it('honors CategoryDefinition color in deterministic mode when set', () => {
    expect(
      assignGroupColor('cat:development', 'deterministic', {
        category: { color: 'purple' },
      }),
    ).toBe('purple');
    expect(assignGroupColor('cat:development', 'deterministic', { categoryColor: 'pink' })).toBe(
      'pink',
    );
  });

  it('round-robins to the least-used color with palette-order tie-break', () => {
    expect(
      assignGroupColor('domain:next', 'round-robin', { existingColors: ['grey', 'blue'] }),
    ).toBe('red');
    expect(
      assignGroupColor('domain:next', 'round-robin', {
        existingColors: ['grey', 'blue', 'blue'],
      }),
    ).toBe('red');
    expect(
      assignGroupColor('domain:next', 'round-robin', {
        existingColors: [...CHROME_GROUP_COLORS],
      }),
    ).toBe('grey');
  });

  it('returns the fixed color in fixed mode with a safe fallback', () => {
    expect(assignGroupColor('domain:any', 'fixed', { fixedColor: 'orange' })).toBe('orange');
    expect(assignGroupColor('domain:any', 'fixed')).toBe('blue');
  });
});
