import { expect, it } from "vitest";
import { publicSubmission } from "./public-submission";

const task = {
  id: "task-1", creatorAddress: "creator", workerAddress: "worker", txCreate: "create",
  txSubmit: null, state: "OPEN", submissionContent: "staged work", submissionHash: "commitment",
};

it("keeps staged work private while open or reclaimed before submission", () => {
  const hidden = { workerAddress: null, submissionContent: null, submissionHash: null };
  expect(publicSubmission(task)).toEqual(hidden);
  expect(publicSubmission({ ...task, state: "REFUNDED" })).toEqual(hidden);
});

it("keeps confirmed work and explicitly labeled sample work readable", () => {
  expect(publicSubmission({ ...task, state: "HELD", txSubmit: "submit" }).submissionContent).toBe(task.submissionContent);
  expect(publicSubmission({ ...task, id: "demo-1" }).submissionContent).toBe(task.submissionContent);
});
