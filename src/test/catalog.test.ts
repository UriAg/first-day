import { describe, expect, it } from 'vitest';
import { offered, type Course } from '../chapters/catalog';

const course = (slug: string, status: Course['status']): Course => ({
  slug,
  title: slug,
  topic: 'x',
  premise: 'x',
  status,
});

describe('the courses a build offers', () => {
  const list = [course('a', 'available'), course('b', 'preview'), course('c', 'soon')];

  it('keeps a course in preview closed in production', () => {
    expect(offered(list, false).map((c) => c.status)).toEqual(['available', 'soon', 'soon']);
  });

  it('opens it where previews are on', () => {
    expect(offered(list, true).map((c) => c.status)).toEqual(['available', 'available', 'soon']);
  });
});
