// commit-msg hook entry point. Husky runs `node scripts/git/commit-msg.mts "$1"`,
// where $1 is the path to the file holding the proposed commit message.
// Validates in Local_Mode, so fixup!/squash!/amend! commits are allowed here.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { validateCommitMessage } from "./rules.mts";

export const USAGE = "usage: node scripts/git/commit-msg.mts <commit-message-file>";
export const HINT =
  "hint: your message is saved in .git/COMMIT_EDITMSG; retry with git commit -e -F .git/COMMIT_EDITMSG";

/**
 * Validates the commit message file named by `argv[2]`.
 * Returns the exit code: 0 accepted, 1 rejected or unreadable, 2 usage error.
 */
export function run(
  argv: string[],
  readFile: (path: string) => string,
  stderr: (text: string) => void,
): number {
  const path = argv[2];
  if (path === undefined || path === "") {
    stderr(`${USAGE}\n`);
    return 2;
  }

  let text: string;
  try {
    text = readFile(path);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    stderr(`error: cannot read commit message file ${path}: ${reason}\n`);
    return 1;
  }

  const verdict = validateCommitMessage(text, "local");
  if (verdict.ok) return 0;

  stderr(`${verdict.message}\n${HINT}\n`);
  return 1;
}

function isEntryPoint(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return import.meta.url === pathToFileURL(entry).href;
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  process.exitCode = run(
    process.argv,
    (path) => readFileSync(path, "utf8"),
    (text) => process.stderr.write(text),
  );
}
