/** What is wrong with a form, and in which field. `field` is null when no single field is to blame. */
export interface FieldProblem<F extends string = string> {
  readonly field: F | null;
  readonly message: string;
}

/** The message to show under `field`, or null. */
export function fieldMessage(problem: FieldProblem | null, field: string): string | null {
  return problem?.field === field ? problem.message : null;
}

/** The message that belongs to the whole form, or null. */
export function formMessage(problem: FieldProblem | null): string | null {
  return problem && problem.field === null ? problem.message : null;
}
