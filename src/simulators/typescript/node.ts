import { Worker } from 'node:worker_threads';
import { connectProjectClient, type ProjectClient } from './client';
import { createCompiler } from './compiler/compile';
import { connectJudge, type Judge } from './judge/client';
import { createRunner, type Sandbox } from './runner';

/**
 * The same compiler and runtime, for tests in Node: the code runs in a clean `node:vm` realm inside
 * a thread, which is what can be killed. Never import it from the app: it brings the compiler.
 */
const THREAD = `
const { parentPort, workerData } = require('node:worker_threads');
const vm = require('node:vm');
const post = (text) => parentPort.postMessage(text);
const crash = (error) => post(JSON.stringify({ type: 'crash', message: String(error) }));
const onMessage = (callback) => parentPort.on('message', callback);
const onUnhandled = (callback) => {
  process.on('unhandledRejection', callback);
  process.on('uncaughtException', callback);
};
try {
  const { start } = vm.runInContext(workerData.runtime, vm.createContext({}));
  start({ post, turn: (callback) => setImmediate(callback), onUnhandled, onMessage }, workerData.input).catch(crash);
} catch (error) {
  crash(error);
}`;

export const nodeSandbox: Sandbox = {
  open(payload, onMessage, onCrash) {
    const thread = new Worker(THREAD, { eval: true, workerData: payload });
    thread.on('message', onMessage);
    thread.on('error', (error) => {
      onCrash(String(error));
    });
    return {
      send(text) {
        thread.postMessage(text);
      },
      kill() {
        thread.removeAllListeners('message');
        void thread.terminate();
      },
    };
  },
};

export function createNodeProjectClient(options: { debounceMs?: number } = {}): ProjectClient {
  return connectProjectClient({
    compiler: createCompiler(),
    runner: createRunner(nodeSandbox),
    debounceMs: 0,
    ...options,
  });
}

/** The same judge as the browser's, with the same code, in a thread. */
export function createNodeJudge<Request, Answer>(
  source: () => Promise<string>,
  options: { timeLimit?: number } = {},
): Judge<Request, Answer> {
  return connectJudge({ sandbox: nodeSandbox, source, debounceMs: 0, ...options });
}
