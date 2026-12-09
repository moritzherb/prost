import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import BigButton from './BigButton';
import { CodePending } from './CloudBits';

const noop = () => {};

describe('a button waiting on its request', () => {
  it('says so, is marked busy and takes no second tap', () => {
    const out = renderToStaticMarkup(<BigButton busy>Delete</BigButton>);
    expect(out).toContain('One moment');
    expect(out).not.toContain('Delete');
    expect(out).toMatch(/disabled=""/);
    expect(out).toContain('aria-busy="true"');
  });

  it('is its normal self otherwise', () => {
    const out = renderToStaticMarkup(<BigButton>Delete</BigButton>);
    expect(out).toContain('Delete');
    expect(out).not.toContain('disabled');
    expect(out).not.toContain('aria-busy');
  });

  it('stays disabled for its own reason when not busy', () => {
    expect(renderToStaticMarkup(<BigButton disabled>Go</BigButton>)).toMatch(/disabled=""[^>]*>Go</);
  });
});

describe('a code on its way', () => {
  it('holds the code’s place with placeholders nobody can tap', () => {
    const out = renderToStaticMarkup(<CodePending busy sample="XXXXXX" onRetry={noop} />);
    expect(out).toContain('role="status"');
    expect(out).toContain('cloud-code-skel');
    expect(out).toContain('aria-hidden="true"');
    expect(out).not.toContain('<button');
  });

  it('says what went wrong and offers to try again', () => {
    const out = renderToStaticMarkup(<CodePending busy={false} error="No connection." sample="XXXXXX" onRetry={noop} />);
    expect(out).toContain('No connection.');
    expect(out).toContain('Try again');
    expect(out).not.toContain('cloud-code-skel');
  });

  it('shows nothing once the code is there', () => {
    expect(renderToStaticMarkup(<CodePending busy={false} sample="XXXXXX" onRetry={noop} />)).toBe('');
  });
});

describe('a button in a form', () => {
  it('is a plain button unless it sends the form', () => {
    expect(renderToStaticMarkup(<BigButton>Go</BigButton>)).toContain('type="button"');
    expect(renderToStaticMarkup(<BigButton type="submit">Add friend</BigButton>)).toContain('type="submit"');
  });
});
