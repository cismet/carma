import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";

/**
 * Writes a data file and its checksum next to it (`<file>.md5`). The app keeps
 * such files in the browser and loads them again only when the checksum
 * changes; without one it would never notice new data.
 */
export const writeWithChecksum = async (
  file: string,
  text: string
): Promise<void> => {
  await writeFile(file, text);
  await writeFile(
    `${file}.md5`,
    `${createHash("md5").update(text).digest("hex")}\n`
  );
};
