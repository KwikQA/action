// KwikQA writes HTML by atomic replacement. A fresh report has a new file identity
// even when its contents match the previous run. Let the CLI enforce --output policy.
import { appendFile, lstat, mkdtemp, open } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { basename, join } from "node:path";
import { pipeline } from "node:stream/promises";

const output = process.env.KQA_ACTION_OUTPUT;
const identity = (stat) => `${stat.dev}:${stat.ino}`;
const stat = await lstat(output, { bigint: true }).catch((error) => {
  if (error.code !== "ENOENT") throw error;
});

if (process.argv[2] === "before") {
  console.log(stat?.isFile() ? identity(stat) : "absent");
} else if (stat?.isFile() && identity(stat) !== process.argv[3]) {
  const file = await open(output, "r");
  try {
    const prefix = Buffer.alloc(4096);
    await file.read(prefix, 0, prefix.length, 0);
    if (identity(await file.stat({ bigint: true })) === identity(stat) &&
        prefix.includes('<meta name="kwikqa-report"')) {
      // Only the generated directory reaches upload-artifact's glob parser. Read
      // from the same file handle even if another job replaces the path.
      const dir = await mkdtemp(join(process.env.RUNNER_TEMP, "kwikqa-report-"));
      const name = basename(output).startsWith(".") ? "kwikqa-report.html" : basename(output);
      await pipeline(file.createReadStream({ start: 0 }), createWriteStream(join(dir, name), { flags: "wx" }));
      await appendFile(process.env.GITHUB_OUTPUT, `fresh-report=${dir}\n`);
    }
  } finally {
    await file.close();
  }
}
