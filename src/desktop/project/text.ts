export const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

export const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));
