import { describe, expect, it, vi } from "vitest";

import type { SearchResult, SearchResultItem } from "../..";
import { searchHouseNumbers, splitHouseNumber } from "./houseNumbers";

const street = (
  sorter: number,
  string: string,
  houseNumbers: SearchResultItem["houseNumbers"]
): SearchResultItem => ({
  sorter,
  string,
  xSearchData: string,
  glyph: "road",
  crs: "3857",
  x: 0,
  y: 0,
  more: { zl: 17 },
  type: "adressen",
  houseNumbers,
});

const results = (
  ...items: [SearchResultItem, number][]
): SearchResult<SearchResultItem>[] =>
  items.map(([item, score], refIndex) => ({ item, score, refIndex }));

describe("splitHouseNumber", () => {
  it.each([
    ["Hauptstraße 12", "Hauptstraße", "12"],
    ["Hauptstraße 12a", "Hauptstraße", "12a"],
    ["Am Markt 12 A", "Am Markt", "12a"],
    ["Hauptstr.5", "Hauptstr.", "5"],
    ["Straße des 17. Juni 3", "Straße des 17. Juni", "3"],
  ])("%s", (input, name, number) => {
    expect(splitHouseNumber(input)).toEqual({ street: name, number });
  });

  it("leaves an input without a number alone", () => {
    expect(splitHouseNumber("Hauptstraße")).toBeUndefined();
    expect(splitHouseNumber("Straße des 17. Juni")).toBeUndefined();
    expect(splitHouseNumber("12")).toBeUndefined();
  });
});

describe("searchHouseNumbers", () => {
  const haupt = street(1, "Hauptstraße", [
    ["1", 10, 11],
    ["12", 20, 21],
    ["12a", 30, 31],
    ["2", 40, 41],
  ]);
  const hafen = street(2, "Hafenstraße", [["12", 50, 51]]);

  it("offers the numbers of the matching streets, the typed one first", () => {
    const search = vi.fn((text: string) =>
      text === "Hauptstraße"
        ? results([haupt, 0], [hafen, 0.3])
        : results([haupt, 0.2])
    );
    const found = searchHouseNumbers("Hauptstraße 12", search);
    expect(found?.map(({ item, score }) => [item.string, score])).toEqual([
      ["Hauptstraße 12", 0],
      ["Hauptstraße 12a", 0.1],
      ["Hafenstraße 12", 0.3],
    ]);
    expect(found?.[0].item).toMatchObject({
      x: 20,
      y: 21,
      glyph: "home",
      more: { zl: 18 },
    });
    expect(found?.[0].item).not.toHaveProperty("houseNumbers");
    expect(new Set(found?.map(({ item }) => item.sorter)).size).toBe(3);
  });

  it("keeps an entry whose whole name was typed", () => {
    const numbered = street(3, "Straße 42", []);
    const plain = street(4, "Straße", [["42", 1, 2]]);
    const found = searchHouseNumbers("Straße 42", (text) =>
      text === "Straße 42" ? results([numbered, 0]) : results([plain, 0])
    );
    expect(found?.map(({ item }) => item)).toEqual([
      numbered,
      expect.objectContaining({ string: "Straße 42", x: 1, y: 2 }),
    ]);
  });

  it("answers nothing when no street has the number", () => {
    expect(
      searchHouseNumbers("Hauptstraße 99", () => results([haupt, 0]))
    ).toBeUndefined();
  });
});
