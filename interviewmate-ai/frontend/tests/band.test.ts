import { expect, test } from "vitest";
import { band, interview } from "../lib/client";
test("practice bands", () =>
  expect([59, 60, 70, 80, 90].map(band)).toEqual([
    "Needs Practice",
    "Developing",
    "Good",
    "Very Good",
    "Excellent",
  ]));
test("resume destination", () =>
  expect(interview("a")).toBe("/dashboard/interview/a"));
