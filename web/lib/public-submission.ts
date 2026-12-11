import { isSampleRow } from "./sample-data";

type Submission = {
  id: string;
  creatorAddress: string;
  txCreate: string | null;
  txSubmit: string | null;
  state: string;
  workerAddress: string | null;
  submissionContent: string | null;
  submissionHash: string | null;
};

export function publicSubmission(task: Submission) {
  // A draft is private until the confirmation path binds it to submit_work.
  // Sample rows retain their explicitly labeled, wallet-free walkthrough.
  if ((!task.txSubmit || task.state === "OPEN" || task.state === "PENDING") && !isSampleRow(task)) {
    return { workerAddress: null, submissionContent: null, submissionHash: null };
  }
  return {
    workerAddress: task.workerAddress,
    submissionContent: task.submissionContent,
    submissionHash: task.submissionHash,
  };
}
