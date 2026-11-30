// The error raised when the latest review failed.
export function latestReviewFailedError(issueKey: string): Error {
  return new Error(`the latest review of ${issueKey} failed`);
}
