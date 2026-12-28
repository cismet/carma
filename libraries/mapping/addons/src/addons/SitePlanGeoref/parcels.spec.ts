import { describe, expect, it } from "vitest";
import { findParcel, parcelsOfFileName } from "./parcels";

const bounds = [7.1, 51.2, 7.2, 51.3];
const data = {
  "3279": {
    gemarkung: "Cronenberg",
    flure: {
      "002": {
        flur: "002",
        flurstuecke: { "02518/0304": { bounds }, "04105": { bounds } },
      },
    },
  },
};

describe("parcelsOfFileName", () => {
  it("lists every parcel, with and without a Nenner", () => {
    expect(
      parcelsOfFileName("007021-01p_3279-002-4105_3279-002-2518-304.jpg", data)
    ).toEqual(["Cronenberg-002-4105", "Cronenberg-002-2518/304"]);
  });

  it("works before the parcel data is there", () => {
    expect(parcelsOfFileName("x_3279-022-365.tif", undefined)).toEqual([
      "3279-022-365",
    ]);
  });

  it("finds nothing in a name without a parcel", () => {
    expect(parcelsOfFileName("007022-01b.jpg", data)).toEqual([]);
  });
});

describe("findParcel", () => {
  it("finds what the file name gave, and its own value again", () => {
    for (const text of ["Cronenberg-002-4105", "Cronenberg-002-2518/304"]) {
      const parcel = findParcel(text, data);
      expect(parcel?.parcelData?.bounds).toEqual(bounds);
      expect(findParcel(parcel!.value, data)?.value).toBe(parcel!.value);
    }
  });

  it("finds nothing for an unknown or unfinished parcel", () => {
    expect(findParcel("Cronenberg-002-312", data)).toBeUndefined();
    expect(findParcel("Cronenberg-002-", data)).toBeUndefined();
    expect(findParcel("", data)).toBeUndefined();
  });
});
