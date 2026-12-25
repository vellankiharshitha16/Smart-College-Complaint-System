import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import App from "../App";

let departments = [
  {
    id: 1,
    name: "IT Support",
    code: "IT_SUPPORT",
    category_key: "Internet",
    description: "Campus network",
    contact_email: "it@example.edu",
    escalation_hours: 24,
    is_active: true,
    created_at: "2026-12-25T08:00:00Z",
    updated_at: "2026-12-25T08:00:00Z",
  },
];

let staffRequests = [
  {
    id: 30,
    full_name: "Pending Sam",
    email: "sam@college.edu",
    role: "staff",
    department_id: null,
    requested_department_id: 1,
    approval_status: "pending",
    approval_note: "IT desk",
    is_active: false,
    created_at: "2026-12-25T09:00:00Z",
  },
];

let reports = [];

const server = setupServer(
  http.get("/api/auth/me", () =>
    HttpResponse.json({
      id: 1,
      full_name: "Root Admin",
      email: "admin@college.edu",
      role: "admin",
      department_id: null,
      approval_status: "approved",
      is_active: true,
      created_at: "2026-12-25T08:00:00Z",
    })
  ),
  http.get("/api/admin/analytics/daily", () =>
    HttpResponse.json({
      period_type: "daily",
      date: "2026-12-25",
      total_complaints: 4,
      unresolved_complaints: 2,
      resolved_complaints: 2,
      safety_flagged_count: 1,
      possible_duplicate_count: 1,
      system_open_backlog: 2,
      category_distribution: { Internet: 2, Electrical: 2 },
      severity_distribution: { Critical: 1, Medium: 3 },
      department_distribution: { "IT Support": 2, "Electrical Maintenance": 2 },
      resolution_time_stats: { resolved_count: 2, avg_hours: 3.5, median_hours: 3.5, min_hours: 2.0, max_hours: 5.0 },
      recurring_patterns: [{ pattern: "hostel wifi slow", category: "Internet", occurrences: 2 }],
      comparison_with_previous_period: { total_delta: 2, total_percent_change: 100.0 },
    })
  ),
  http.get("/api/admin/departments", () => HttpResponse.json(departments)),
  http.post("/api/admin/departments", async ({ request }) => {
    const body = await request.json();
    const created = {
      id: 2,
      ...body,
      is_active: true,
      created_at: "2026-12-25T10:00:00Z",
      updated_at: "2026-12-25T10:00:00Z",
    };
    departments = [...departments, created];
    return HttpResponse.json(created, { status: 201 });
  }),
  http.get("/api/admin/staff-requests", () => HttpResponse.json(staffRequests)),
  http.post("/api/admin/staff-requests/30/approve", async ({ request }) => {
    const body = await request.json();
    staffRequests = [
      {
        ...staffRequests[0],
        approval_status: "approved",
        is_active: true,
        department_id: body.department_id,
      },
    ];
    return HttpResponse.json(staffRequests[0]);
  }),
  http.get("/api/admin/reports", () => HttpResponse.json(reports)),
  http.post("/api/admin/reports/generate", async ({ request }) => {
    const body = await request.json();
    const rep = {
      id: 1,
      report_type: body.report_type,
      period_start: "2026-12-25",
      period_end: "2026-12-25",
      title: "Daily Complaint Management Report - 2026-12-25",
      metrics: { total_complaints: 4 },
      narrative_summary: "Daily Management Report: 4 complaints recorded.",
      generator_mode: "python_sql",
      created_at: "2026-12-25T12:00:00Z",
    };
    reports = [rep];
    return HttpResponse.json(rep, { status: 201 });
  }),
  http.get("/api/admin/audit-logs", () =>
    HttpResponse.json([
      {
        id: 1,
        actor_user_id: 1,
        target_user_id: 30,
        department_id: 1,
        action: "staff_request_approved",
        old_value: "pending",
        new_value: "approved",
        note: "Assigned department 'IT Support'",
        created_at: "2026-12-25T11:00:00Z",
      },
    ])
  ),
  http.get("/api/admin/nlp/evaluation", () =>
    HttpResponse.json({
      selected_model: "tfidf_linear_svm",
      model_version: "tfidf-v1",
      dataset_stats: {
        original_rows: 840,
        unique_normalized_rows: 491,
        template_group_count: 130,
        avg_word_count_unique: 7.83,
      },
      models: {
        tfidf_linear_svm: {
          evaluation_strategy: "StratifiedGroupKFold(n_splits=5)",
          accuracy: 0.6436,
          macro_f1: 0.6378,
          weighted_f1: 0.6373,
          per_category: { Internet: { precision: 0.75, recall: 0.7857, f1_score: 0.7674, support: 42 } },
        },
      },
      limitations: ["Small dataset (491 unique texts)."],
    })
  )
);

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
});
afterAll(() => server.close());

describe("Stage 5: Admin Dashboard", () => {
  it("renders analytics overview, approves staff request with department, and generates report", async () => {
    const user = userEvent.setup();
    sessionStorage.setItem("scms_session_token", "admin-token");
    window.history.pushState({}, "", "/admin");
    render(<App />);

    expect(await screen.findByRole("heading", { name: /executive complaint analytics/i })).toBeInTheDocument();
    expect(await screen.findByText("hostel wifi slow")).toBeInTheDocument();

    // Navigate to Staff Requests & approve Pending Sam
    await user.click(screen.getByRole("link", { name: /staff requests/i }));
    expect(await screen.findByText("Pending Sam")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^approve$/i }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /approve & assign department/i }));
    expect(await screen.findByText(/approved pending sam/i)).toBeInTheDocument();

    // Navigate to Departments & create a department
    await user.click(screen.getByRole("link", { name: /^departments$/i }));
    expect(await screen.findByText("IT Support")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /new department/i }));
    await user.type(screen.getByLabelText(/department name/i), "Sports Office");
    await user.type(screen.getByLabelText(/^code \*/i), "SPORTS");
    await user.click(screen.getByRole("button", { name: /save department/i }));
    expect(await screen.findByText("Sports Office")).toBeInTheDocument();

    // Navigate to Management Reports & generate a report
    await user.click(screen.getByRole("link", { name: /management reports/i }));
    await user.click(screen.getByRole("button", { name: /generate report/i }));
    expect(await screen.findByText("Daily Complaint Management Report - 2026-12-25")).toBeInTheDocument();

    // Navigate to Audit Logs & NLP Evaluation
    await user.click(screen.getByRole("link", { name: /audit logs/i }));
    expect(await screen.findByText(/assigned department 'it support'/i)).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: /nlp evaluation/i }));
    expect(await screen.findByText(/840 \/ 491/i)).toBeInTheDocument();
  });
});
