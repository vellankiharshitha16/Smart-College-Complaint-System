import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import App from "../App";

let complaintState = {
  id: 201,
  student_id: 10,
  student_name: "Student A",
  department_id: 3,
  department_name: "Electrical Maintenance",
  title: "Live wire sparks",
  raw_text: "Exposed live wire sparking in Block B",
  normalized_text: "exposed live wire sparking in block b",
  location: "Block B",
  category: "Electrical",
  severity: "Critical",
  status: "Under Review",
  needs_human_review: true,
  safety_flagged: true,
  possible_duplicate: false,
  resolution_notes: null,
  resolved_at: null,
  created_at: "2026-12-25T10:00:00Z",
  updated_at: "2026-12-25T10:00:00Z",
  analysis: {
    predicted_category: "Electrical",
    confidence_score: 0.88,
    is_low_confidence: false,
    top_predictions: [{ category: "Electrical", confidence: 0.88 }],
    model_name: "tfidf_linear_svm",
    model_version: "tfidf-v1",
    severity_level: "Critical",
    severity_reason: "Safety-related indicator detected (live wire, sparks).",
    matched_rules: ["safety_indicator:live wire"],
    safety_indicator_triggered: true,
    escalation_threshold_hours: 2,
    sentiment_enabled: false,
    is_possible_duplicate: false,
    max_similarity_score: 0.1,
    duplicate_matches: [],
  },
  recommendation: {
    category: "Electrical",
    severity: "Critical",
    department_name: "Electrical Maintenance",
    rule_code: "electrical__critical",
    recommended_actions: ["Isolate exposed wiring before repair."],
    guidance_summary: "[Critical] Route to Electrical Maintenance.",
  },
  active_assignment: {
    id: 1,
    department_id: 3,
    department_name: "Electrical Maintenance",
    assigned_to_user_id: null,
    assigned_to_name: null,
    is_active: true,
    created_at: "2026-12-25T10:00:00Z",
  },
};

const initialSnapshot = structuredClone(complaintState);

const server = setupServer(
  http.get("/api/auth/me", () =>
    HttpResponse.json({
      id: 50,
      full_name: "Elec Staff",
      email: "elec@college.edu",
      role: "staff",
      department_id: 3,
      approval_status: "approved",
      is_active: true,
      created_at: "2026-12-25T08:00:00Z",
    })
  ),
  http.get("/api/staff/complaints", () => HttpResponse.json([complaintState])),
  http.get("/api/complaints/201", () => HttpResponse.json(complaintState)),
  http.get("/api/complaints/201/history", () => HttpResponse.json([])),
  http.patch("/api/complaints/201/assignment", async ({ request }) => {
    const body = await request.json();
    complaintState = {
      ...complaintState,
      status: "Assigned",
      active_assignment: {
        ...complaintState.active_assignment,
        assigned_to_user_id: body.assigned_to_user_id,
        assigned_to_name: "Elec Staff",
      },
    };
    return HttpResponse.json(complaintState);
  }),
  http.patch("/api/complaints/201/review", async ({ request }) => {
    const body = await request.json();
    complaintState = {
      ...complaintState,
      severity: body.corrected_severity || complaintState.severity,
      needs_human_review: !body.clear_human_review_flag,
    };
    return HttpResponse.json(complaintState);
  }),
  http.patch("/api/complaints/201/status", async ({ request }) => {
    const body = await request.json();
    complaintState = {
      ...complaintState,
      status: body.status,
      resolution_notes: body.resolution_notes || complaintState.resolution_notes,
    };
    return HttpResponse.json(complaintState);
  })
);

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  complaintState = structuredClone(initialSnapshot);
  server.resetHandlers();
});
afterAll(() => server.close());

describe("Stage 4: Staff Dashboard", () => {
  it("renders department queue and supports self-assignment, review, and status update", async () => {
    const user = userEvent.setup();
    sessionStorage.setItem("scms_session_token", "staff-token");
    window.history.pushState({}, "", "/staff");
    render(<App />);

    expect(await screen.findByText("Live wire sparks")).toBeInTheDocument();
    await user.click(screen.getByText("Live wire sparks"));

    expect(await screen.findByRole("button", { name: /claim \/ assign to me/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /claim \/ assign to me/i }));
    expect(await screen.findByText(/assigned to elec staff/i)).toBeInTheDocument();

    // Update severity in human review
    await user.selectOptions(screen.getByLabelText(/^severity$/i), "High");
    await user.click(screen.getByRole("button", { name: /save human review/i }));
    expect(await screen.findByText(/human review saved/i)).toBeInTheDocument();

    // Update status to Resolved with confirmation modal
    await user.selectOptions(screen.getByLabelText(/next status/i), "Resolved");
    await user.click(screen.getByRole("button", { name: /update status/i }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /confirm resolved/i }));
    expect(await screen.findByText(/status updated to resolved/i)).toBeInTheDocument();
  });
});
