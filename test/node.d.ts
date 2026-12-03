// The things of node's the tests use: reading a file of the kit, and, for the
// line the sandbox gives away (test/line.test.ts), a temporary directory, the
// files in it, and the tar and yardr programs it runs. The project has no types
// of node's, for the page uses none of it, so each is named here as the test
// calls it.
declare module "node:fs/promises" {
  export function readFile(path: URL): Promise<Uint8Array<ArrayBuffer>>;
}

declare module "node:fs" {
  export function mkdirSync(path: string, options?: { recursive?: boolean }): void;
  export function mkdtempSync(prefix: string): string;
  export function readFileSync(path: string, encoding: "utf8"): string;
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void;
  export function writeFileSync(path: string, data: string | Uint8Array): void;
}

declare module "node:os" {
  export function tmpdir(): string;
}

declare module "node:path" {
  export function join(...parts: string[]): string;
}

declare module "node:child_process" {
  export interface SpawnResult {
    status: number | null;
    stdout: string;
    stderr: string;
    error?: Error;
  }
  export function spawnSync(command: string, args: string[], options: { encoding: "utf8"; env?: Record<string, string>; timeout?: number }): SpawnResult;
}

declare const process: { env: Record<string, string | undefined> };
