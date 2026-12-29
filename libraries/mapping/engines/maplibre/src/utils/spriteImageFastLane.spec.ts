import { beforeEach, describe, expect, it, vi } from "vitest";

const queue = vi.hoisted(() => ({ limit: 16 }));

vi.mock("maplibre-gl", () => ({
  default: {
    getMaxParallelImageRequests: () => queue.limit,
    setMaxParallelImageRequests: (limit: number) => {
      queue.limit = limit;
    },
  },
}));

import { letSpriteImagesPassTheQueue } from "./spriteImageFastLane";

describe("letSpriteImagesPassTheQueue", () => {
  beforeEach(() => {
    queue.limit = 16;
  });

  it("opens the queue for a sprite sheet and closes it after the task", async () => {
    letSpriteImagesPassTheQueue("SpriteImage");
    expect(queue.limit).toBeGreaterThan(1000);
    await Promise.resolve();
    expect(queue.limit).toBe(16);
  });

  it("returns to the regular limit after several sheets in one go", async () => {
    letSpriteImagesPassTheQueue("SpriteImage");
    letSpriteImagesPassTheQueue("SpriteImage");
    await Promise.resolve();
    expect(queue.limit).toBe(16);
  });

  it("leaves the queue alone for tiles", () => {
    letSpriteImagesPassTheQueue("Tile");
    letSpriteImagesPassTheQueue(undefined);
    expect(queue.limit).toBe(16);
  });
});
