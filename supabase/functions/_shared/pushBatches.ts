/**
 * Expo push batches, grouped by EAS project.
 *
 * The push service belongs to a project, not to an account: a request carrying
 * tokens from two projects is rejected wholesale ("the recipient device is not
 * registered"). That is why a device that moves between our apps — customer app
 * and rider app are separate Expo projects — has to be pushed at the project it
 * registered with.
 *
 * `device_tokens.expo_project_id` records that project at registration time.
 * Rows written before the column existed carry `null`; those fall back to the
 * sweep's default project (`EXPO_PROJECT_ID`), which is where a single-project
 * install always registered.
 *
 * Pure on purpose: the sweep itself is a Deno function with side effects, but
 * the grouping rule — "no batch may mix projects, and order is preserved" — is
 * exactly the part that must be testable.
 */

export interface RoutableTask {
  /** EAS project the token was registered against, or null for legacy rows. */
  project_id?: string | null;
}

export interface ProjectBatch<T extends RoutableTask> {
  /** The project this batch must be sent to. */
  projectId: string;
  tasks: T[];
}

/**
 * Splits tasks into per-project batches of at most `size` messages.
 *
 * - a batch never mixes projects (Expo would reject it);
 * - the first-seen order of projects is kept, so the fallback project (the
 *   most common one) starts as early as it did before routing existed;
 * - within a project, the incoming task order is kept — the sweep's fairness
 *   order and its lease bookkeeping both depend on it;
 * - tasks without a project id use `defaultProjectId`.
 */
export function batchesByProject<T extends RoutableTask>(
  tasks: readonly T[],
  defaultProjectId: string,
  size: number,
): ProjectBatch<T>[] {
  if (tasks.length === 0) return [];
  const limit = Math.max(1, Math.floor(size));
  const groups = new Map<string, T[]>();
  for (const task of tasks) {
    const projectId = task.project_id || defaultProjectId;
    const group = groups.get(projectId);
    if (group) group.push(task);
    else groups.set(projectId, [task]);
  }
  const batches: ProjectBatch<T>[] = [];
  for (const [projectId, group] of groups) {
    for (let i = 0; i < group.length; i += limit) {
      batches.push({ projectId, tasks: group.slice(i, i + limit) });
    }
  }
  return batches;
}
