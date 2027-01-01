import { DatabaseSync, type StatementSync } from "node:sqlite";
import { lstatSync } from "node:fs";
import type { SessionRoleValues } from "../config/edit.js";
import type { Config } from "../config/schema.js";
import { makeParentFolders } from "../parent-folders.js";
import { roleDatabasePath } from "./layout.js";
import { runLayoutMigration } from "./layout-migration.js";
import { layoutSteps, type LayoutStepContext } from "./layout-steps.js";
import { migrate } from "./migrate.js";
import { plannerMigrations } from "./planner-migrations.js";
import { renamePlannerDatabase } from "./role-database-file.js";
import { configureSqlite, explainBusy } from "./sqlite.js";
import { immediateTransaction } from "./transaction.js";

// What a start gave its session. Each value is null for a session that started without it.
export interface StoredStartValues {
  sessionId: string | null;
  provider: string | null;
  model: string | null;
  effort: string | null;
  config: Record<string, unknown> | null;
  subagents: Record<string, unknown> | null;
}

// The part of an insert that stores the start values. An insert without it stores NULL in each of their columns.
interface WithStartValues {
  startValues?: StoredStartValues;
}

export interface NewSpecPlannerRecord {
  repoKey: string;
  slug: string;
  initialName: string;
  number: number;
  tabId: string | null;
  paneId: string | null;
  parentPaneId: string | null;
}

// A forced end is for a planner that the user gave up.
export type EndKind = "normal" | "forced";

export interface SpecPlannerRecord extends NewSpecPlannerRecord {
  roleId: number;
  approvals: string[];
  ended: boolean;
}

// A ticket planner. For a ticket set planner, milestoneSlug is the name slug. tabId, paneId and reportPaneId are from
// its current session, which is the newest one.
export interface TicketPlanner {
  roleId: number;
  repoKey: string;
  milestoneSlug: string;
  initialName: string;
  runNumber: number;
  noMilestone: boolean; // true for a ticket set planner
  ended: boolean;
  endKind: EndKind | null; // null for an open ticket planner
  tabId: string | null;
  paneId: string | null;
  reportPaneId: string | null;
}

export interface TicketPlannerSession {
  tabId: string | null;
  paneId: string | null;
  reportPaneId: string | null;
  startedAt: string | null;
}

// True when found is a ticket planner with no forced end. One with a forced end does not count, because the user gave
// it up.
export function ticketPlannerStarted(found: TicketPlanner | undefined): boolean {
  return found !== undefined && found.endKind !== "forced";
}

// An orchestrator with an open role. ownName, tabId, paneId and reportPaneId are from its current session, which is the
// newest one.
export interface Orchestrator {
  roleId: number;
  repoKey: string;
  slug: string; // the name slug
  initialName: string;
  ownName: string | null; // null for a session from before the own name column
  tabId: string | null;
  paneId: string | null;
  reportPaneId: string | null;
}

export interface PlannerStore {
  findSpecPlanner(repoKey: string, initialName: string): SpecPlannerRecord | undefined;
  insertSpecPlanner(record: NewSpecPlannerRecord & WithStartValues): void;
  newestSpecPlanner(repoKey: string, slug: string): SpecPlannerRecord | undefined;
  // The open spec planner with the newest start. An ended one does not count.
  findOpenSpecPlanner(repoKey: string, slug: string): SpecPlannerRecord | undefined;
  // One more than the highest number of the milestone. The newest start does not always have the highest number.
  nextSpecPlannerNumber(repoKey: string, slug: string): number;
  approveSpec(repoKey: string, slug: string): void;
  // Marks an open role as ended and stores the kind. It gives true only if this call wrote them, so the first end counts.
  endRole(roleId: number, kind: EndKind): boolean;
  // Removes the end mark and the kind.
  reopenRole(roleId: number): void;
  // An open ticket planner comes before an ended one, and then the newest one comes first.
  findTicketPlanner(repoKey: string, milestoneSlug: string): TicketPlanner | undefined;
  // One more than the highest run number of the slug. The run of a ticket set planner also counts, because its folder
  // is run 1.
  nextTicketPlannerRun(repoKey: string, milestoneSlug: string): number;
  // The run numbers of the milestone planners with the slug, below run, the highest number first. It leaves out each
  // ticket set planner.
  ticketPlannerRunsBefore(repoKey: string, milestoneSlug: string, run: number): number[];
  // Stores the ticket planner and its first session. It gives the ID of the role row. Only a codex session has
  // providerSessionId, which is its Codex ID.
  insertTicketPlanner(
    input: Omit<TicketPlanner, "roleId" | "ended" | "endKind"> & {
      tabId: string;
      paneId: string;
      providerSessionId?: string;
    } & WithStartValues,
  ): number;
  // Removes the role row and its session rows.
  removeTicketPlanner(roleId: number): void;
  // Adds a session to the role and gives the ID of the session row. It changes no other row. Only a session of an
  // orchestrator has orchestratorOwnName.
  addRoleSession(
    input: {
      roleId: number;
      tabId: string;
      paneId: string;
      reportPaneId: string | null;
      orchestratorOwnName?: string;
    } & WithStartValues,
  ): number;
  // Removes only the session row. The role row always stays.
  removeRoleSession(sessionId: number): void;
  // The start values of the newest session of the role. It gives undefined if one of the five values is NULL or if the
  // role has no session. It never reads an older session.
  newestStartValues(roleId: number): SessionRoleValues | undefined;
  // All sessions of the role, the oldest first. The last one is the current session.
  ticketPlannerSessions(roleId: number): TicketPlannerSession[];
  // Whether the role has a session with this pane.
  hasTicketPlannerSession(roleId: number, paneId: string): boolean;
  // The initial name of the role that has a session with this session ID.
  initialNameOfSession(sessionId: string): string | undefined;
  // Stores the Codex ID of the codex session with this session ID. It throws if the database has no such session or if
  // the session has another Codex ID.
  setProviderSessionId(sessionId: string, providerSessionId: string): void;
  // An ended orchestrator does not count.
  findOrchestrator(repoKey: string, slug: string): Orchestrator | undefined;
  // Stores one session. It uses the open role of the orchestrator, which keeps its first initial name, or makes a role.
  // It gives the ID of the session row.
  insertOrchestratorStart(
    start: Omit<Orchestrator, "roleId" | "ownName"> & {
      ownName?: string;
      tabId: string;
      paneId: string;
    } & WithStartValues,
  ): number;
  // Removes the session row, and also the role row when the role has no other session.
  removeOrchestratorStart(sessionId: number): void;
  close(): void;
}

interface PlannerRow {
  role_id: number;
  repo_key: string;
  milestone_slug: string;
  initial_name: string;
  spec_planner_number: number;
  tab_id: string | null;
  pane_id: string | null;
  report_pane_id: string | null;
  ended: number;
  approved_at: string | null;
}

interface TicketPlannerRow {
  id: number;
  repo_key: string;
  milestone_slug: string;
  initial_name: string;
  ticket_planner_run: number;
  ticket_planner_no_milestone: number;
  end_kind: EndKind | null;
  ended: number;
  tab_id: string | null;
  pane_id: string | null;
  report_pane_id: string | null;
}

// config and subagents hold JSON text.
type StartValuesRow = Record<keyof SessionRoleValues, string | null>;

function rowsToRecord(rows: PlannerRow[]): SpecPlannerRecord | undefined {
  const first = rows[0];
  if (first === undefined) return undefined;
  return {
    roleId: first.role_id,
    repoKey: first.repo_key,
    slug: first.milestone_slug,
    initialName: first.initial_name,
    number: first.spec_planner_number,
    tabId: first.tab_id,
    paneId: first.pane_id,
    parentPaneId: first.report_pane_id,
    approvals: rows.flatMap((row) => (row.approved_at === null ? [] : [row.approved_at])),
    ended: first.ended !== 0,
  };
}

function requireRunningSpecPlannerId(guard: StatementSync, repoKey: string, slug: string): number {
  const row = guard.get(repoKey, slug) as { id: number; ended: number } | undefined;
  if (row === undefined) throw new Error(`Repo ${repoKey} slug ${slug} has no start record`);
  if (row.ended !== 0) throw new Error(`Repo ${repoKey} slug ${slug} work ended`);
  return row.id;
}

async function setUp(db: DatabaseSync, context: LayoutStepContext) {
  explainBusy(() => {
    configureSqlite(db);
    migrate(db, plannerMigrations);
  });
  await runLayoutMigration(db, context, layoutSteps);
  // The spec planner of the newest start that the condition on its role gives, with one row for each approval.
  const newestStart = (condition: string) => `SELECT n.*, a.approved_at
    FROM (SELECT r.id AS role_id, r.repo_key, r.milestone_slug, r.initial_name, r.spec_planner_number, r.ended,
        s.tab_id, s.pane_id, s.report_pane_id
      FROM roles r JOIN role_sessions s ON s.role_id = r.id
      WHERE r.role_type = 'spec-planner' AND ${condition}
      ORDER BY s.id DESC LIMIT 1) n
    LEFT JOIN spec_planner_approvals a ON a.role_id = n.role_id
    ORDER BY a.approved_at, a.id`;
  return {
    insertRole: db.prepare(`INSERT INTO roles
      (role_type, repo_key, milestone_slug, initial_name, spec_planner_number)
      VALUES ('spec-planner', ?, ?, ?, ?)
      RETURNING id`),
    insertSession: db.prepare(`INSERT INTO role_sessions
      (role_id, tab_id, pane_id, report_pane_id, started_at,
        session_id, provider_session_id, provider, model, effort, config, subagents,
        orchestrator_own_name)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    setProviderSessionId: db.prepare(`UPDATE role_sessions SET provider_session_id = ?
      WHERE session_id = ? AND provider = 'codex' AND (provider_session_id IS NULL OR provider_session_id = ?)`),
    codexSession: db.prepare("SELECT id FROM role_sessions WHERE session_id = ? AND provider = 'codex'"),
    find: db.prepare(newestStart("r.repo_key = ? AND r.initial_name = ?")),
    newest: db.prepare(newestStart("r.repo_key = ? AND r.milestone_slug = ?")),
    findOpen: db.prepare(newestStart("r.repo_key = ? AND r.milestone_slug = ? AND r.ended = 0")),
    nextNumber: db.prepare(`SELECT coalesce(max(spec_planner_number), 0) + 1 AS number FROM roles
      WHERE role_type = 'spec-planner' AND repo_key = ? AND milestone_slug = ?`),
    guard: db.prepare(`SELECT r.id, r.ended FROM roles r JOIN role_sessions s ON s.role_id = r.id
      WHERE r.role_type = 'spec-planner' AND r.repo_key = ? AND r.milestone_slug = ?
      ORDER BY s.id DESC LIMIT 1`),
    approve: db.prepare("INSERT INTO spec_planner_approvals (role_id, approved_at) VALUES (?, ?)"),
    end: db.prepare("UPDATE roles SET ended = 1, end_kind = ? WHERE id = ? AND ended = 0"),
    reopen: db.prepare("UPDATE roles SET ended = 0, end_kind = NULL WHERE id = ?"),
    insertTicketPlanner: db.prepare(`INSERT INTO roles
      (role_type, repo_key, milestone_slug, initial_name, ticket_planner_run, ticket_planner_no_milestone)
      VALUES ('ticket-planner', ?, ?, ?, ?, ?)
      RETURNING id`),
    findTicketPlanner: db.prepare(`SELECT r.id, r.repo_key, r.milestone_slug, r.initial_name, r.ticket_planner_run,
        r.ticket_planner_no_milestone, r.end_kind, r.ended, s.tab_id, s.pane_id, s.report_pane_id
      FROM roles r
      LEFT JOIN role_sessions s ON s.id = (SELECT max(id) FROM role_sessions WHERE role_id = r.id)
      WHERE r.role_type = 'ticket-planner' AND r.repo_key = ? AND r.milestone_slug = ?
      ORDER BY r.ended ASC, r.id DESC LIMIT 1`),
    nextTicketPlannerRun: db.prepare(`SELECT coalesce(max(ticket_planner_run), 0) + 1 AS number FROM roles
      WHERE role_type = 'ticket-planner' AND repo_key = ? AND milestone_slug = ?`),
    ticketPlannerRunsBefore: db.prepare(`SELECT DISTINCT ticket_planner_run AS number FROM roles
      WHERE role_type = 'ticket-planner' AND repo_key = ? AND milestone_slug = ?
        AND ticket_planner_run < ? AND ticket_planner_no_milestone = 0
      ORDER BY ticket_planner_run DESC`),
    ticketPlannerSessions: db.prepare(`SELECT tab_id AS tabId, pane_id AS paneId, report_pane_id AS reportPaneId,
        started_at AS startedAt
      FROM role_sessions WHERE role_id = ? ORDER BY id`),
    newestStartValues: db.prepare(`SELECT provider, model, effort, config, subagents
      FROM role_sessions WHERE role_id = ? ORDER BY id DESC LIMIT 1`),
    ticketPlannerSessionInPane: db.prepare("SELECT id FROM role_sessions WHERE role_id = ? AND pane_id = ? LIMIT 1"),
    initialNameOfSession: db.prepare(`SELECT r.initial_name AS initialName
      FROM roles r JOIN role_sessions s ON s.role_id = r.id WHERE s.session_id = ?`),
    insertOrchestrator: db.prepare(`INSERT INTO roles
      (role_type, repo_key, milestone_slug, initial_name)
      VALUES ('orchestrator', ?, ?, ?)
      RETURNING id AS roleId`),
    findOrchestrator: db.prepare(`SELECT r.id AS roleId, r.repo_key AS repoKey, r.milestone_slug AS slug,
        r.initial_name AS initialName, s.orchestrator_own_name AS ownName, s.tab_id AS tabId, s.pane_id AS paneId,
        s.report_pane_id AS reportPaneId
      FROM roles r
      LEFT JOIN role_sessions s ON s.id = (SELECT max(id) FROM role_sessions WHERE role_id = r.id)
      WHERE r.role_type = 'orchestrator' AND r.ended = 0 AND r.repo_key = ? AND r.milestone_slug = ?
      ORDER BY r.id DESC LIMIT 1`),
    removeSession: db.prepare("DELETE FROM role_sessions WHERE id = ? RETURNING role_id AS roleId"),
    anySession: db.prepare("SELECT id FROM role_sessions WHERE role_id = ? LIMIT 1"),
    removeSessions: db.prepare("DELETE FROM role_sessions WHERE role_id = ?"),
    removeRole: db.prepare("DELETE FROM roles WHERE id = ?"),
  };
}

const jsonOrNull = (value: Record<string, unknown> | null | undefined): string | null =>
  value == null ? null : JSON.stringify(value);

// Stores a session that starts at this moment, and gives the ID of its row.
function storeSession(
  insertSession: StatementSync,
  session: {
    roleId: number;
    tabId: string | null;
    paneId: string | null;
    reportPaneId: string | null;
    orchestratorOwnName?: string;
    providerSessionId?: string;
  } & WithStartValues,
): number {
  const { roleId, tabId, paneId, reportPaneId, orchestratorOwnName, providerSessionId, startValues } = session;
  const { lastInsertRowid } = insertSession.run(
    roleId,
    tabId,
    paneId,
    reportPaneId,
    new Date().toISOString(),
    startValues?.sessionId ?? null,
    providerSessionId ?? null,
    startValues?.provider ?? null,
    startValues?.model ?? null,
    startValues?.effort ?? null,
    jsonOrNull(startValues?.config),
    jsonOrNull(startValues?.subagents),
    orchestratorOwnName ?? null,
  );
  return Number(lastInsertRowid);
}

async function openPlannerStoreFile(path: string, context: LayoutStepContext): Promise<PlannerStore> {
  const db = new DatabaseSync(path);
  let statements: Awaited<ReturnType<typeof setUp>>;
  try {
    statements = await setUp(db, context);
  } catch (error) {
    db.close();
    throw error;
  }

  return {
    findSpecPlanner(repoKey, initialName) {
      return rowsToRecord(statements.find.all(repoKey, initialName) as unknown as PlannerRow[]);
    },
    insertSpecPlanner(record) {
      immediateTransaction(db, () => {
        const role = statements.insertRole.get(record.repoKey, record.slug, record.initialName, record.number) as {
          id: number;
        };
        const { tabId, paneId, parentPaneId: reportPaneId, startValues } = record;
        storeSession(statements.insertSession, { roleId: role.id, tabId, paneId, reportPaneId, startValues });
      });
    },
    newestSpecPlanner(repoKey, slug) {
      return rowsToRecord(statements.newest.all(repoKey, slug) as unknown as PlannerRow[]);
    },
    findOpenSpecPlanner(repoKey, slug) {
      return rowsToRecord(statements.findOpen.all(repoKey, slug) as unknown as PlannerRow[]);
    },
    nextSpecPlannerNumber(repoKey, slug) {
      return (statements.nextNumber.get(repoKey, slug) as { number: number }).number;
    },
    approveSpec(repoKey, slug) {
      immediateTransaction(db, () => {
        const id = requireRunningSpecPlannerId(statements.guard, repoKey, slug);
        const approvedAt = new Date().toISOString();
        statements.approve.run(id, approvedAt);
      });
    },
    endRole(roleId, kind) {
      return immediateTransaction(db, () => Number(statements.end.run(kind, roleId).changes) > 0);
    },
    reopenRole(roleId) {
      immediateTransaction(db, () => {
        statements.reopen.run(roleId);
      });
    },
    findTicketPlanner(repoKey, milestoneSlug) {
      const row = statements.findTicketPlanner.get(repoKey, milestoneSlug) as TicketPlannerRow | undefined;
      if (row === undefined) return undefined;
      return {
        roleId: row.id,
        repoKey: row.repo_key,
        milestoneSlug: row.milestone_slug,
        initialName: row.initial_name,
        runNumber: row.ticket_planner_run,
        noMilestone: row.ticket_planner_no_milestone !== 0,
        ended: row.ended !== 0,
        endKind: row.end_kind,
        tabId: row.tab_id,
        paneId: row.pane_id,
        reportPaneId: row.report_pane_id,
      };
    },
    nextTicketPlannerRun(repoKey, milestoneSlug) {
      return (statements.nextTicketPlannerRun.get(repoKey, milestoneSlug) as { number: number }).number;
    },
    ticketPlannerRunsBefore(repoKey, milestoneSlug, run) {
      const rows = statements.ticketPlannerRunsBefore.all(repoKey, milestoneSlug, run) as { number: number }[];
      return rows.map(({ number }) => number);
    },
    insertTicketPlanner(input) {
      return immediateTransaction(db, () => {
        const role = statements.insertTicketPlanner.get(
          input.repoKey,
          input.milestoneSlug,
          input.initialName,
          input.runNumber,
          input.noMilestone ? 1 : 0,
        ) as { id: number };
        storeSession(statements.insertSession, { ...input, roleId: role.id });
        return role.id;
      });
    },
    removeTicketPlanner(roleId) {
      immediateTransaction(db, () => {
        statements.removeSessions.run(roleId);
        statements.removeRole.run(roleId);
      });
    },
    addRoleSession(input) {
      return immediateTransaction(db, () => storeSession(statements.insertSession, input));
    },
    removeRoleSession(sessionId) {
      immediateTransaction(db, () => {
        statements.removeSession.run(sessionId);
      });
    },
    newestStartValues(roleId) {
      const row = statements.newestStartValues.get(roleId) as StartValuesRow | undefined;
      if (row === undefined) return undefined;
      const { provider, model, effort, config, subagents } = row;
      if (provider === null || model === null || effort === null || config === null || subagents === null) {
        return undefined;
      }
      return {
        provider,
        model,
        effort,
        config: JSON.parse(config) as Record<string, unknown>,
        subagents: JSON.parse(subagents) as Record<string, unknown>,
      };
    },
    ticketPlannerSessions(roleId) {
      const rows = statements.ticketPlannerSessions.all(roleId) as unknown as TicketPlannerSession[];
      return rows.map(({ tabId, paneId, reportPaneId, startedAt }) => ({ tabId, paneId, reportPaneId, startedAt }));
    },
    hasTicketPlannerSession(roleId, paneId) {
      return statements.ticketPlannerSessionInPane.get(roleId, paneId) !== undefined;
    },
    initialNameOfSession(sessionId) {
      const row = statements.initialNameOfSession.get(sessionId) as { initialName: string } | undefined;
      return row?.initialName;
    },
    setProviderSessionId(sessionId, providerSessionId) {
      immediateTransaction(db, () => {
        const { changes } = statements.setProviderSessionId.run(providerSessionId, sessionId, providerSessionId);
        if (Number(changes) > 0) return;
        throw new Error(
          statements.codexSession.get(sessionId) === undefined
            ? `the role database has no Codex session with the session ID ${sessionId}`
            : `the session ${sessionId} already has another Codex ID`,
        );
      });
    },
    findOrchestrator(repoKey, slug) {
      const row = statements.findOrchestrator.get(repoKey, slug) as Orchestrator | undefined;
      if (row === undefined) return undefined;
      return {
        roleId: row.roleId,
        repoKey: row.repoKey,
        slug: row.slug,
        initialName: row.initialName,
        ownName: row.ownName,
        tabId: row.tabId,
        paneId: row.paneId,
        reportPaneId: row.reportPaneId,
      };
    },
    insertOrchestratorStart(start) {
      return immediateTransaction(db, () => {
        const { roleId } = (statements.findOrchestrator.get(start.repoKey, start.slug) ??
          statements.insertOrchestrator.get(start.repoKey, start.slug, start.initialName)) as { roleId: number };
        return storeSession(statements.insertSession, { ...start, roleId, orchestratorOwnName: start.ownName });
      });
    },
    removeOrchestratorStart(sessionId) {
      immediateTransaction(db, () => {
        const session = statements.removeSession.get(sessionId) as { roleId: number } | undefined;
        if (session === undefined || statements.anySession.get(session.roleId) !== undefined) return;
        statements.removeRole.run(session.roleId);
      });
    },
    close() {
      db.close();
    },
  };
}

export async function openPlannerStore(config: Config, env: NodeJS.ProcessEnv): Promise<PlannerStore> {
  const { dataRoot } = config;
  const path = roleDatabasePath(dataRoot);
  makeParentFolders(path);
  renamePlannerDatabase(dataRoot);
  return openPlannerStoreFile(path, { config, env });
}

export async function openExistingPlannerStore(
  config: Config,
  env: NodeJS.ProcessEnv,
): Promise<PlannerStore | undefined> {
  const { dataRoot } = config;
  renamePlannerDatabase(dataRoot);
  const path = roleDatabasePath(dataRoot);
  if (lstatSync(path, { throwIfNoEntry: false }) === undefined) return undefined;
  return openPlannerStoreFile(path, { config, env });
}
