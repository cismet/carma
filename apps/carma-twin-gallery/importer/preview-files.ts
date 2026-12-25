import { createHash } from "node:crypto";

/** one picture per layer of a service, wherever the catalog lists it */
export const previewName = (url: string, names: string): string =>
  `${createHash("sha1")
    .update(`${url} ${names}`)
    .digest("hex")
    .slice(0, 16)}.webp`;

export const previewUrl = (portal: string, name: string): string =>
  `../twins/${portal}/previews/${name}`;
