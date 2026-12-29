/** The simulator's own voice, for what it does not have. Never a made-up success. */
export function notAvailable(what: string): Error {
  return new Error(`simulador: \`${what}\` todavía no está disponible en este escenario.`);
}

/** An object that answers with the simulator's message to anything it does not have. */
export function honest<T extends object>(target: T, name: (property: string) => string): T {
  return new Proxy(target, {
    get(object, property, receiver) {
      if (typeof property === 'symbol' || property in object || property === 'then') {
        return Reflect.get(object, property, receiver) as unknown;
      }
      throw notAvailable(name(property));
    },
  });
}
