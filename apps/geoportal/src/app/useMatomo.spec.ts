import { describe, expect, it } from "vitest";

import { pageAddressOf } from "./useMatomo";

const BASE = "http://localhost:4201/";

describe("pageAddressOf", () => {
  it("ignores a map move: position, zoom, turn, tilt and height", () => {
    expect(
      pageAddressOf(`${BASE}#/?3d&lat=51.25&lng=7.2&zoom=18&p=60&data=x`)
    ).toBe(
      pageAddressOf(
        `${BASE}#/?3d&lat=51.26&lng=7.21&zoom=17&b=35.8&p=45&h=300&data=x`
      )
    );
  });

  it("ignores the long camera key names too", () => {
    expect(pageAddressOf(`${BASE}#/?bearing=10&pitch=20&altitude=5`)).toBe(
      pageAddressOf(`${BASE}#/?bearing=90&pitch=40&altitude=50`)
    );
  });

  it("counts a change of the layers", () => {
    expect(pageAddressOf(`${BASE}#/?lat=51.25&data=x`)).not.toBe(
      pageAddressOf(`${BASE}#/?lat=51.25&data=y`)
    );
  });

  it("counts a switch between 2D and 3D", () => {
    expect(pageAddressOf(`${BASE}#/?3d&lat=51.25`)).not.toBe(
      pageAddressOf(`${BASE}#/?2d&lat=51.25`)
    );
  });

  it("counts a change of the route", () => {
    expect(pageAddressOf(`${BASE}#/?lat=51.25`)).not.toBe(
      pageAddressOf(`${BASE}#/other?lat=51.25`)
    );
  });
});
