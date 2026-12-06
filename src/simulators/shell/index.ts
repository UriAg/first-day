/**
 * Generic simulated shell: tokenizer, virtual filesystem and builtins.
 * See docs/architecture/technical-design.md §2.5. It is independent of Docker: commands from other
 * simulators come in as `externals` in `execute`.
 */
export type {
  DirNode,
  ExternalCommand,
  ExternalContext,
  FileNode,
  FsNode,
  NodeMeta,
  OutputChunk,
  ShellResult,
  ShellState,
  VirtualFS,
} from './types';
export { DEFAULT_MTIME, createFS, lookup, normalizePath, removeNode, walk, writeFile } from './fs';
export { simulatorMessage, splitLines } from './command';
export { completePath, finish, splitWords, type Completion } from './complete';
export { BUILTIN_NAMES, createShell, execute, promptText, type CreateShellOptions } from './shell';
export { parse, tokenize } from './tokenizer';
