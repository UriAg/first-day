/**
 * Docker simulator: state, rules and commands. Plain TypeScript.
 * See docs/architecture/technical-design.md §2.
 *
 * The UI uses a `Machine` (host shell + Docker world + open sessions): `run` for each line,
 * `advance` with the elapsed time, `interrupt` for Ctrl+C and `prompt` for the prompt.
 * Chapters provide the world snapshot and the apps' behaviors (`AppBehavior`).
 */
export type * from './types';
export type { ExecSession, LogStream } from './output';
export { docker } from './docker';
export { complete } from './complete';
export type { Completion } from '../shell';
export { hexId, humanDuration, humanSize, rfc3339Nano, shortId } from './format';
export {
  advance,
  advanceWorld,
  cancelQuestion,
  composePlan,
  createMachine,
  hostRequest,
  interrupt,
  isStreaming,
  pendingQuestion,
  poll,
  prompt,
  run,
  type Machine,
  worldRequest,
  type ComposePlanStep,
  type RunOptions,
  type RunResult,
} from './machine';
export {
  containerMemory,
  containersMemory,
  globalOomThreshold,
  hostMemory,
  nextGlobalOom,
  pressureOf,
  split as splitHostMemory,
  type HostMemory,
} from './hostmem';
export {
  KERNEL_BUILD,
  KERNEL_RELEASE,
  ctimePrefix,
  isKillLine,
  journalPrefix,
  kernelOnly,
  newKernel,
  pidAt,
  renderMessage,
  rfc3339Prefix,
  seedKernel,
  taskLine,
  uptimePrefix,
  type OomCause,
  type TaskRow,
} from './kernel';
export {
  KERN_LOG,
  UNAVAILABLE,
  kernLogNode,
  parseJournalTime,
  renderFree,
  scaleSize,
} from './hosttools';
export { goMap } from './template';
export { composeService, container, dockerArgs, image, type CommandEvent } from './predicates';
export {
  COMPOSE_VERSION,
  ENGINE_BUILD,
  ENGINE_VERSION,
  composeServices,
  networkConfigHash,
  projectNetwork,
  serviceConfigHash,
  serviceContainer,
  type ProjectNetwork,
  type ServiceModel,
} from './compose-project';
export {
  DEFAULT_BRIDGE,
  lowestFreeIp,
  networkModeOf,
  RESTART_FIRST_WAIT,
  RESTART_MAX_WAIT,
  RESTART_RESET_RUN,
} from './daemon';
export { advanceWorldEvents } from './clock';
export { DEFAULT_HOST, MIB, memoryAt, memoryCeiling, memorySwapOf, parseRam } from './memory';
export { redisClient, storeKey, withRedis } from './redis';
export {
  MYSQL_DATADIR,
  MYSQL_INITDB,
  MYSQL_WRITE_BYTES,
  diskFullLine,
  diskWaitStarted,
  dumpInfo,
  dumpText,
  mysqlStoreKey,
  runSql,
  seedMysql,
  servesMysql,
  withMysql,
  type DumpInfo,
} from './mysql';
export {
  ANONYMOUS_LABEL,
  anonymousName,
  anonymousVolumesOf,
  isAnonymous,
  usersOf,
  volumeSize,
} from './volumes';
export { containerView, readInContainer, volumeFiles, volumeFilesOf } from './container-fs';
export { STDIN_NOT_A_TERMINAL } from './exec';
export { containerStats, type StatsRow } from './stats';
export { publishedRequest, type Origin, type PublishedRequest } from './host';
export { parseDotenv } from './compose-vars';
export { composeFileError, ramInBytes } from './compose-validate';
export { asMap, parseYaml, type Yaml, type YamlMap } from './yaml';
export {
  parseFlags,
  type CommandSpec,
  type FlagSpec,
  type ParsedFlags,
  type ParseResult,
} from './args';
export {
  buildImage,
  type BuildHooks,
  type BuildOutcome,
  type BuildRequest,
  type RunStepContext,
  type RunStepResult,
} from './build';
export { parseDockerfile, parseDockerignore, type Instruction } from './dockerfile';
export type { WaitState } from './compose-wait';
export { ALPINE_BINARIES, alpineImage, type AlpineRelease } from './alpine';
export {
  HOST_NETWORK,
  NONE_NETWORK,
  allNetworks,
  configuredNetwork,
  endpointsOf,
  findNetwork,
  isPredefined,
  networkStatusOf,
} from './network-model';
export {
  EMBEDDED_DNS,
  FALLBACK_NAMESERVERS,
  hasEmbeddedDns,
  lookupName,
  nameserverOf,
  type Lookup,
} from './dns';
export { normalizeProjectName, validProjectName } from './commands';
export {
  CONTAINERD_ROOT,
  DOCKER_MANAGED,
  bytesFreedByRemoving,
  cacheRecordId,
  cacheRecords,
  calibrateDisk,
  diskStatus,
  dockerBytes,
  freeBytes,
  imageUsage,
  layerBytes,
  withHostFiles,
  type CacheRecord,
  type DiskStatus,
  type ImageUsage,
} from './disk';
export {
  DEFAULT_LOG_CONFIG,
  jsonLineBytes,
  logConfigOf,
  logDiskBytes,
  logFilesOf,
  visibleLogBytes,
  logPath,
  rotationOf,
} from './logs';
export { manifestDigest } from './build';
