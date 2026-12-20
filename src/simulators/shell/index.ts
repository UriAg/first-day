/**
 * Generic simulated shell: tokenizer, virtual filesystem and builtins.
 * See docs/architecture/technical-design.md §2.5. It is independent of Docker: commands from other
 * simulators come in as `externals` in `execute`.
 */
export type {
  AskInfo,
  EditRequest,
  DirNode,
  ExternalCommand,
  ExternalContext,
  FileNode,
  FsNode,
  MeasuredLine,
  NodeMeta,
  OutputChunk,
  PendingInput,
  ShellResult,
  ShellState,
  VirtualFS,
} from './types';
export {
  DEFAULT_MTIME,
  baseName,
  byteLength,
  createFS,
  lookup,
  nodeAt,
  normalizePath,
  parentPath,
  putNode,
  removeNode,
  walk,
  writeFile,
} from './fs';
export { simulatorMessage, splitLines } from './command';
export { completePath, finish, splitWords, type Completion } from './complete';
export {
  BUILTIN_NAMES,
  createShell,
  execute,
  saveEdited,
  promptText,
  type CreateShellOptions,
  type ExecuteOptions,
} from './shell';
export { parse, tokenize } from './tokenizer';
