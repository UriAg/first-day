/** The part of Vitest that the course offers. The captures run it with the real one. */
declare module 'vitest' {
  type Body = () => void;
  interface Expectation {
    toBe(expected: unknown): void;
    toEqual(expected: unknown): void;
    toContain(expected: unknown): void;
    toHaveLength(expected: number): void;
    toThrow(expected?: string): void;
  }
  export function test(name: string, body: Body): void;
  export function describe(name: string, body: Body): void;
  export function expect(actual: unknown): Expectation & { not: Expectation };
  export const vi: { setSystemTime(moment: Date): void; useRealTimers(): void };
}
