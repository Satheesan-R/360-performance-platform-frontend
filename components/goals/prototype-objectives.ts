import type { ObjectiveRow } from "./objectives.types";
import type { GoalRelations, PrototypeObjective } from "./prototype-goal-eligibility";

// The existing six UI 01 records are the complete shared prototype objective seed.
// Standalone objectives.fixture.ts is not imported into the app or used on failure.
const base = { planId: "demo-plan", planTitle: "Banking Application Delivery", canViewDetails: true, approval: "approved" as const, status: "active" as const };
const seed: readonly ObjectiveRow[] = [
  { ...base, id: "org", title: "Deliver a secure banking application", description: "Deliver a secure and reliable banking platform with agreed milestones.", scope: "organization", ownerName: "Anika Rao", reportedProgress: 58.5, verifiedProgress: 57 },
  { ...base, id: "dept", title: "Deliver engineering requirements", description: "Complete engineering deliverables and quality milestones.", scope: "department", ownerName: "Nimal Perera", reportedProgress: 57.5, verifiedProgress: 55 },
  { ...base, id: "team", title: "Build reliable backend services", description: "Deliver tested API integrations and backend functionality.", scope: "team", ownerName: "Kavitha Kumar", reportedProgress: 55, verifiedProgress: 50 },
  { ...base, id: "individual", title: "Develop the authentication module", description: "Implement authentication APIs and complete technical documentation.", scope: "individual", ownerName: "Employee A", reportedProgress: 40, verifiedProgress: 30 },
  { ...base, id: "proposal", title: "Improve API error handling", description: "Reduce recurring API defects through structured error handling.", scope: "individual", ownerName: "Employee A", status: "draft", approval: "pending", reportedProgress: 0, verifiedProgress: 0 },
  { ...base, id: "training", title: "Complete security awareness training", description: "Complete the required training and evidence review.", scope: "individual", ownerName: "Employee A", status: "completed", reportedProgress: 100, verifiedProgress: 100 },
];

const relations: Record<string, GoalRelations> = {
  org: { ownerId: "emp_hr", parentId: null, departmentId: null, teamId: null },
  dept: { ownerId: "emp_manager", parentId: "org", departmentId: "dep_eng", teamId: null },
  team: { ownerId: "emp_lead", parentId: "dept", departmentId: null, teamId: "team_backend" },
  individual: { ownerId: "emp_a", parentId: "team", departmentId: null, teamId: null },
  proposal: { ownerId: "emp_a", parentId: "team", departmentId: null, teamId: null },
  training: { ownerId: "emp_a", parentId: "org", departmentId: null, teamId: null },
};
export function getPrototypeObjectiveSeed(): PrototypeObjective[] {
  return structuredClone(seed.map(row => ({ ...row, ...relations[row.id] })));
}
