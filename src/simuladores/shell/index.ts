/**
 * Shell simulado genérico: tokenizer, filesystem virtual y builtins.
 * Ver docs/arquitectura/diseno-tecnico.md §2.5. Es independiente de Docker: los comandos de otros
 * simuladores llegan como `externals` en `execute`.
 */
export type {
  DirNode,
  ExternalCommand,
  FileNode,
  FsNode,
  NodeMeta,
  OutputChunk,
  ShellResult,
  ShellState,
  VirtualFS,
} from './types';
export { DEFAULT_MTIME, createFS, lookup, normalizePath } from './fs';
export { createShell, execute, promptText, type CreateShellOptions } from './shell';
export { parse, tokenize } from './tokenizer';
