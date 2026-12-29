import type { SearchResult, SearchResultItem } from "../..";

/**
 * House numbers of a street, carried by the street's own search entry:
 * `[number, x, y]` in the entry's crs. A city's register has hundreds of
 * thousands of addresses; searching them one by one on every keystroke takes
 * seconds, searching its few thousand streets first takes milliseconds.
 */
export type HouseNumber = [number: string, x: number, y: number];

/** how many of the best matching streets are asked for a house number */
const MAX_STREETS = 6;
const HOUSE_NUMBER_ZOOM = 18;
/** a result this close matches the whole input, e.g. a street "Straße 42" */
const WHOLE_INPUT_SCORE = 0.05;

const normalized = (text: string): string =>
  text.toLowerCase().replace(/\s+/g, "");

/** "Am Markt 12 a" is street "Am Markt" and number "12a" */
export const splitHouseNumber = (
  input: string
): { street: string; number: string } | undefined => {
  const match = /^(.*\D)\s*?(\d+\s?[a-z]?(?:\s?[-/]\s?\d*\s?[a-z]?)?)$/i.exec(
    input.trim()
  );
  const street = match?.[1].replace(/[\s,]+$/, "");
  return match && street ? { street, number: normalized(match[2]) } : undefined;
};

const houseNumbersOf = (
  { item, refIndex, score = 0 }: SearchResult<SearchResultItem>,
  number: string
): SearchResult<SearchResultItem>[] => {
  const { houseNumbers = [], ...street } = item;
  return houseNumbers.flatMap(([candidate, x, y], index) => {
    if (!normalized(candidate).startsWith(number)) {
      return [];
    }
    const string = `${street.string} ${candidate}`;
    return [
      {
        refIndex,
        // the number as typed comes before longer ones
        score: normalized(candidate) === number ? score : score + 0.1,
        item: {
          ...street,
          string,
          xSearchData: string,
          glyph: "home",
          x,
          y,
          // an id of its own, between this street's and the next one's
          sorter: street.sorter + (index + 1) / 10000,
          more: { ...street.more, zl: HOUSE_NUMBER_ZOOM },
        },
      },
    ];
  });
};

/**
 * Answers an input that ends in a house number from the streets that carry
 * theirs; undefined when it does not, or when no street has the number.
 */
export const searchHouseNumbers = (
  input: string,
  search: (text: string) => SearchResult<SearchResultItem>[]
): SearchResult<SearchResultItem>[] | undefined => {
  const parts = splitHouseNumber(input);
  if (!parts) {
    return undefined;
  }
  const numbers = search(parts.street)
    .filter(({ item }) => item.houseNumbers?.length)
    .slice(0, MAX_STREETS)
    .flatMap((street) => houseNumbersOf(street, parts.number));
  return numbers.length === 0
    ? undefined
    : [
        ...search(input).filter(
          ({ score }) => score !== undefined && score < WHOLE_INPUT_SCORE
        ),
        ...numbers,
      ];
};
