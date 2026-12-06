/**
 * Git working copies and their remote, as data. The simulator only implements what a server's
 * clone needs (`git pull`, `log`, `status`, `rev-parse`, `show --stat`); the history and the
 * commits that arrive during the story are the chapter's data.
 */

export interface GitPerson {
  name: string;
  email: string;
}

/** A change to one file of the working tree, relative to the repository's root. */
export interface GitFileChange {
  /** The new content, or `null` if the commit deletes the file. */
  content: string | null;
  /** Octal mode as git records it (`100644`, `100755`). Default `100644`. */
  mode?: string;
}

export interface GitCommit {
  /** 40 hex digits. */
  sha: string;
  /** The first parent (missing for the first commit the world knows). */
  parent?: string;
  author: GitPerson;
  /** Author date, ms since the epoch (UTC). */
  date: number;
  /** Subject line, then optionally a blank line and a body. */
  message: string;
  /** What it changes. Commits the clone already had may leave it empty. */
  changes: Record<string, GitFileChange>;
  /**
   * Its diffstat, for `git show --stat` of a commit whose previous contents the world does not
   * have. Computed by `git pull` for the commits it brings.
   */
  stat?: GitStat;
}

export interface GitStat {
  files: { path: string; insertions: number; deletions: number }[];
  /** `create mode 100644 api/.dockerignore`, `delete mode …`. */
  modes: string[];
}

/** The server a remote URL points to: the tip of its `main` (what `git pull` brings). */
export interface GitRemote {
  url: string;
  branch: string;
  tip: string;
}

/** A clone on the host. */
export interface GitRepo {
  /** Absolute path of the working copy (the folder with `.git`). */
  path: string;
  branch: string;
  /** `origin`'s URL (`git@git.lumen.example:lumen/lumen.git`). */
  remoteUrl: string;
  head: string;
  /** Where `origin/<branch>` was at the last fetch. */
  fetched: string;
  /** Owner of the files a pull writes. */
  owner: string;
}

export interface GitWorld {
  /** Every commit the story has, pushed or not, by SHA. */
  commits: Record<string, GitCommit>;
  remotes: GitRemote[];
  repos: GitRepo[];
}
