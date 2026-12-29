import { createCompiler } from './compile';
import type { CompilerRequest, CompilerResponse } from './worker-client';

const compiler = createCompiler();
const reply = (response: CompilerResponse) => {
  self.postMessage(response);
};

self.onmessage = async ({ data }: MessageEvent<CompilerRequest>) => {
  try {
    const value =
      data.method === 'check'
        ? await compiler.check(data.project, data.baseline)
        : await compiler.compile(data.project);
    reply({ id: data.id, value });
  } catch (error) {
    reply({ id: data.id, error: String(error) });
  }
};
