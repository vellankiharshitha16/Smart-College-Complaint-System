import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import App from "../App";

const resolvedComplaint = {
  id: 101,
  student_id: 10,
  student_name: "Alice Student",
  department_id: 8,
  department_name: "IT Support",
  title: "Hostel WiFi slow",
  raw_text: "Hostel WiFi is disconnected in Block A.",
  normalized_text: "hostel wifi is disconnected in block a",
  location: "Block A",
  category: "Internet",
  severity: "Medium",
  status: "Resolved",
  needs_human_review: false,
  safety_flagged: false,
  possible_duplicate: false,
  resolution_notes: "Restarted floor switch.",
  resolved_at: "2026-12-25T11:00:00Z",
  created_at: "2026-12-25T09:00:00Z",
  updated_at: "2026-12-25T11:00:00Z",
  analysis: {
    predicted_category: "Internet",
    confidence_score: 0.91,
    is_low_confidence: false,
    top_predictions: [{ category: "Internet", confidence: 0.91 }],
    model_name: "tfidf_linear_svm",
    model_version: "tfidf-v1",
    severity_level: "Medium",
    severity_reason: "Service disruption indicator detected.",
    matched_rules: ["medium_indicator:disconnected"],
    safety_indicator_triggered: false,
    escalation_threshold_hours: 24,
    sentiment_enabled: false,
    is_possible_duplicate: false,
    max_similarity_score: 0.2,
    duplicate_matches: [],
  },
  recommendation: {
    category: "Internet",
    severity: "Medium",
    department_name: "IT Support",
    rule_code: "internet__medium",
    recommended_actions: ["Check campus router or access point."],
    guidance_summary: "[Medium] Route to IT Support (Internet).",
  },
  active_assignment: null,
};

let currentDetail = { ...resolvedComplaint };

const server = setupServer(
  http.get("/api/auth/me", () =>
    HttpResponse.json({
      id: 10,
      full_name: "Alice Student",
      email: "student@college.edu",
      role: "student",
      department_id: null,
      approval_status: "approved",
      is_active: true,
      created_at: "2026-12-25T08:00:00Z",
    })
  ),
  http.get("/api/complaints/my", () => HttpResponse.json([currentDetail])),
  http.post("/api/complaints", async ({ request }) => {
    const body = await request.json();
    return HttpResponse.json(
      {
        ...resolvedComplaint,
        id: 102,
        title: body.title,
        raw_text: body.complaint_text,
        status: "Assigned",
        resolved_at: null,
        resolution_notes: null,
      },
      { status: 201 }
    );
  }),
  http.get("/api/complaints/101", () => HttpResponse.json(currentDetail)),
  http.get("/api/complaints/101/history", () =>
    HttpResponse.json([
      {
        id: 1,
        complaint_id: 101,
        actor_user_id: 10,
        action: "complaint_submitted",
        field_name: "status",
        old_value: null,
        new_value: "Assigned",
        note: "Routed to IT Support",
        created_at: "2026-12-25T09:00:00Z",
      },
    ])
  ),
  http.patch("/api/complaints/101/status", async ({ request }) => {
    const body = await request.json();
    currentDetail = { ...currentDetail, status: body.status, resolution_notes: body.resolution_notes };
    return HttpResponse.json(currentDetail);
  })
);

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  currentDetail = { ...resolvedComplaint };
  server.resetHandlers();
});
afterAll(() => server.close());

describe("Stage 3: Student Dashboard", () => {
  it("displays real complaint summary counts and navigates to submit complaint", async () => {
    const user = userEvent.setup();
    sessionStorage.setItem("scms_session_token", "student-token");
    window.history.pushState({}, "", "/student");
    render(<App />);

    expect(await screen.findByText("Hostel WiFi slow")).toBeInTheDocument();
    expect(screen.getByText("IT Support", { exact: false })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /submit new complaint/i }));
    expect(await screen.findByRole("heading", { name: /submit a complaint/i })).toBeInTheDocument();

    await user.type(screen.getByLabelText(/complaint description/i), "Power outage in lecture hall 2");
    await user.click(screen.getByRole("button", { name: /submit complaint/i }));

    expect(await screen.findByRole("heading", { name: /complaint #102 submitted/i })).toBeInTheDocument();
  });

  it("allows student to reopen a resolved complaint via PATCH /api/complaints/{id}/status", async () => {
    const user = userEvent.setup();
    sessionStorage.setItem("scms_session_token", "student-token");
    window.history.pushState({}, "", "/student/complaints/101");
    render(<App />);

    expect(await screen.findByRole("button", { name: /reopen complaint/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /reopen complaint/i }));
    await user.type(screen.getByLabelText(/reason for reopening/i), "WiFi dropped again.");
    await user.click(screen.getByRole("button", { name: /confirm reopen/i }));

    expect(await screen.findByText("Reopened")).toBeInTheDocument();
  });
});
