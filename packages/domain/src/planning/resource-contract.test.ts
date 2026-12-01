import { describe, expect, it } from "vitest";

import { projectsContract } from "../index.ts";

const id = "3f2b8c1a-9d4e-4f6a-8b2c-1e5d7a9c0b34";
const time = "2026-11-30T06:30:00.123Z";
const metadata = { id, createdAt: time, updatedAt: time };
const names = { shortName: "memlog", title: "Memlog" };

const resources = [
  {
    kind: "projects",
    contract: projectsContract,
    created: names,
    record: { ...metadata, ...names, description: "", archived: false, repositoryPath: null },
  },
];

describe.each(resources)("the $kind API", ({ kind, contract, created, record }) => {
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

  it.each([{}, { title: undefined }, { title: "" }])("refuses the change %j", (change) => {
    expect(item.update.request.safeParse(change).success).toBe(false);
  });
});
