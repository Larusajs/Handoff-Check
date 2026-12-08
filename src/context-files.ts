import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { InputError } from "./validation.js";

/** Only new context commands use these explicit inclusive byte limits. */
export async function readContextBytes(
  path: string,
  limit: number,
): Promise<Buffer> {
  const handle = await open(
    path,
    constants.O_RDONLY | (constants.O_NONBLOCK ?? 0),
  );
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > limit)
      throw new InputError(
        `Context input must be a regular file at most ${limit} bytes`,
      );
    const chunks: Buffer[] = [];
    let bytes = 0;
    while (true) {
      const buffer = Buffer.alloc(Math.min(65536, limit - bytes + 1));
      const read = await handle.read(buffer, 0, buffer.length, bytes);
      if (!read.bytesRead) break;
      bytes += read.bytesRead;
      if (bytes > limit)
        throw new InputError(`Context input exceeds ${limit} bytes`);
      chunks.push(buffer.subarray(0, read.bytesRead));
    }
    return Buffer.concat(chunks);
  } finally {
    await handle.close();
  }
}
