import { expect, test } from "vitest";
import { viewed, VIEWS } from "../src/boot";

test("the address names a view, or the page is the yard's picture", () => {
  expect(VIEWS).toEqual(["plan", "graph"]);
  expect(viewed("?view=plan")).toBe("plan");
  expect(viewed("?theme=snowflake&view=graph")).toBe("graph");
  expect(viewed("")).toBeUndefined();
  expect(viewed("?view=")).toBeUndefined();
  expect(viewed("?view=3d")).toBeUndefined();
});
