import { describe, expect, it } from "vitest";

import { projectsContract } from "../index.ts";

const id = "3f2b8c1a-9d4e-4f6a-8b2c-1e5d7a9c0b34";
const project = {
  id,
  createdAt: "2026-11-30T06:30:00.123Z",
  updatedAt: "2026-11-30T06:30:00.123Z",
  shortName: "claude-plans",
  title: "claude-plans",
  description: "",
  archived: false,
  repositoryPath: null,
};
const newProject = { shortName: "claude-plans", title: "Claude plans" };
// Fields that neither a project nor a change to one may have.
const wrongFields = [
  { shortName: "Claude plans" },
  { title: "   " },
  { title: "Two\nlines" },
  { title: "a".repeat(201) },
  { description: "a".repeat(2001) },
  { repositoryPath: "" },
  { repositoryPath: "/two\nlines" },
];

describe("a project", () => {
  const { response } = projectsContract.item.read;

  it.each([null, "/home/someone/claude-plans"])("may have the repository path %j", (repositoryPath) => {
    expect(response.parse({ ...project, repositoryPath })).toEqual({ ...project, repositoryPath });
  });

  it.each([
    { id: "claude-plans" },
    { createdAt: "yesterday" },
    { updatedAt: "2026-11-30T06:30:00+02:00" },
    { archived: undefined },
    ...wrongFields,
  ])("is not one with %j", (wrong) => {
    expect(response.safeParse({ ...project, ...wrong }).success).toBe(false);
  });
});

describe("a new project", () => {
  const { request } = projectsContract.create;

  it("needs only a short name and a title", () => {
    expect(request.parse(newProject)).toEqual({ ...newProject, description: "", repositoryPath: null });
  });

  it.each(["shortName", "title"])("is refused without its %s", (field) => {
    expect(request.safeParse({ ...newProject, [field]: undefined }).success).toBe(false);
  });

  it.each(["a", "plans-2", "a".repeat(64)])("may have the short name %j", (shortName) => {
    expect(request.safeParse({ ...newProject, shortName }).success).toBe(true);
  });

  it.each(["", "Plans", "two words", "-plans", "plans-", "two--hyphens", "under_score", "a".repeat(65)])(
    "may not have the short name %j",
    (shortName) => {
      expect(request.safeParse({ ...newProject, shortName }).success).toBe(false);
    },
  );

  it("has the spaces around its title removed", () => {
    expect(request.parse({ ...newProject, title: "  Claude plans  " }).title).toBe("Claude plans");
  });

  it.each([
    { title: "a".repeat(200) },
    { description: "a".repeat(2000) },
    { description: "Two\n\tlines" },
    { repositoryPath: "C:\\Users\\someone\\a project" },
    { repositoryPath: "a".repeat(4096) },
  ])("may have %j", (field) => {
    expect(request.safeParse({ ...newProject, ...field }).success).toBe(true);
  });

  it.each([
    { title: "   " },
    { title: "a".repeat(201) },
    { title: "Two\nlines" },
    { title: "Two\u2028lines" },
    { title: "Two\u2029lines" },
    { title: "An \u001B[31mescape" },
    { description: "a".repeat(2001) },
    { repositoryPath: "a".repeat(4097) },
    { repositoryPath: "/two\nlines" },
  ])("may not have %j", (field) => {
    expect(request.safeParse({ ...newProject, ...field }).success).toBe(false);
  });
});

describe("a change to a project", () => {
  const { request } = projectsContract.item.update;

  it.each([
    { shortName: "studio" },
    { title: "Plan Studio" },
    { description: "" },
    { archived: true },
    { archived: false },
    { repositoryPath: null },
    { repositoryPath: "/home/someone/claude-plans" },
  ])("may be %j, and changes nothing else", (change) => {
    expect(request.parse(change)).toEqual(change);
  });

  it("has the spaces around its title removed", () => {
    expect(request.parse({ title: "  Plan Studio  " })).toEqual({ title: "Plan Studio" });
  });

  it.each(wrongFields)("may not be %j", (change) => {
    expect(request.safeParse(change).success).toBe(false);
  });
});
