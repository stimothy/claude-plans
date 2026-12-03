import { describe, expect, it } from "vitest";

import { plansContract, projectsContract } from "../index.ts";

const id = "3f2b8c1a-9d4e-4f6a-8b2c-1e5d7a9c0b34";
const otherId = "7a1c4e9b-2d5f-4a83-9c6e-0b8d3f1a5e72";
const time = "2026-11-30T06:30:00.123Z";
const metadata = { id, createdAt: time, updatedAt: time };
const names = { shortName: "memlog", title: "Memlog" };
// Names that no record may have, and that no change may give one.
const wrongNames = [{ shortName: "Mem log" }, { title: "   " }, { title: "Two\nlines" }, { title: "a".repeat(201) }];

const resources = [
  {
    kind: "projects",
    contract: projectsContract,
    created: names,
    changes: [
      { shortName: "studio" },
      { title: "Plan Studio" },
      { description: "" },
      { archived: true },
      { archived: false },
      { repositoryPath: null },
      { repositoryPath: "/home/someone/claude-plans" },
    ],
    wrongFields: [{ description: "a".repeat(2001) }, { repositoryPath: "" }, { repositoryPath: "/two\nlines" }],
    record: { ...metadata, ...names, description: "", archived: false, repositoryPath: null },
  },
  {
    kind: "plans",
    contract: plansContract,
    created: { ...names, projectIds: [id] },
    changes: [
      { shortName: "project-logs" },
      { title: "Project logs" },
      { state: "archived" },
      { state: "planning" },
      { projectIds: [otherId] },
    ],
    wrongFields: [{ state: "active" }, { projectIds: [] }, { projectIds: ["memlog"] }, { projectIds: [id, id] }],
    record: {
      ...metadata,
      ...names,
      state: "planning",
      projectIds: [id],
      counts: {
        openForUser: 0,
        openForClaude: 0,
        unreviewedAssumptions: 0,
        standingAssumptions: 0,
        standingDecisions: 0,
      },
    },
  },
];

describe.each(resources)("the $kind API", ({ kind, contract, created, changes, wrongFields, record }) => {
  const { path, list, create, item } = contract;

  it("lists and creates at one path", () => {
    expect([path, list.method, create.method]).toEqual([`/api/${kind}`, "GET", "POST"]);
    expect(list.response.parse({ [kind]: [record] })).toEqual({ [kind]: [record] });
    expect(create.response.parse(record)).toEqual(record);
  });

  it("reads, changes, and deletes each at a path that names its id", () => {
    const methods = [item.read.method, item.update.method, item.delete.method];
    expect([item.path, ...methods]).toEqual([`/api/${kind}/:id`, "GET", "PATCH", "DELETE"]);
    expect(item.pathFor(id)).toBe(`/api/${kind}/${id}`);
    expect(item.update.response.parse(record)).toEqual(record);
  });

  it("writes ids in lowercase, so that the same id always compares as equal", () => {
    const shouted = id.toUpperCase();

    expect(item.pathFor(shouted)).toBe(`/api/${kind}/${id}`);
    expect(item.read.response.parse({ ...record, id: shouted })).toEqual(record);
  });

  it.each(["", "memlog", "../settings"])("makes no path from %j, which is not an id", (wrong) => {
    expect(() => item.pathFor(wrong)).toThrow();
  });

  it.each([{ id }, { createdAt: time }, { updatedAt: time }])("lets no client set %j", (field) => {
    expect(create.request.safeParse(created).success).toBe(true);
    expect(create.request.safeParse({ ...created, ...field }).success).toBe(false);
    expect(item.update.request.safeParse({ title: "Another", ...field }).success).toBe(false);
  });

  it.each(Object.keys(created))("creates nothing without its %s", (field) => {
    expect(create.request.safeParse({ ...created, [field]: undefined }).success).toBe(false);
  });

  it.each([...wrongNames, ...wrongFields])("has no record with %j, and takes no such change", (wrong) => {
    expect(item.read.response.safeParse({ ...record, ...wrong }).success).toBe(false);
    expect(item.update.request.safeParse(wrong).success).toBe(false);
  });

  it.each<object>(changes)("takes the change %j, and changes nothing else", (change) => {
    expect(item.update.request.parse(change)).toEqual(change);
  });

  it("removes the spaces around a changed title", () => {
    expect(item.update.request.parse({ title: "  Plan Studio  " })).toEqual({ title: "Plan Studio" });
  });

  it.each([{}, { title: undefined }, { title: "" }])("refuses the change %j", (change) => {
    expect(item.update.request.safeParse(change).success).toBe(false);
  });
});
