import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import App from "../App";

const server = setupServer(
  http.get("/api/auth/departments", () =>
    HttpResponse.json([
      { id: 1, name: "IT Support", code: "IT_SUPPORT", category_key: "Internet", description: "Network" },
      { id: 2, name: "Library Management", code: "LIBRARY", category_key: "Library", description: "Books" },
    ])
  ),
  http.post("/api/auth/login", async ({ request }) => {
    const body = await request.json();
    if (body.email === "pending@college.edu") {
      return HttpResponse.json(
        { detail: "Your staff registration request is pending admin approval." },
        { status: 403 }
      );
    }
    if (body.email === "student@college.edu") {
      return HttpResponse.json({
        access_token: "session-jwt-student",
        token_type: "bearer",
        expires_in_minutes: 60,
        user: {
          id: 10,
          full_name: "Alice Student",
          email: "student@college.edu",
          role: "student",
          department_id: null,
          approval_status: "approved",
          is_active: true,
          created_at: "2026-12-25T10:00:00Z",
        },
      });
    }
    return HttpResponse.json({ detail: "Invalid email or password." }, { status: 401 });
  }),
  http.post("/api/auth/register/staff", async ({ request }) => {
    const body = await request.json();
    return HttpResponse.json(
      {
        message: "Staff registration request submitted and is pending admin approval.",
        user: {
          id: 22,
          full_name: body.full_name,
          email: body.email,
          role: "staff",
          department_id: null,
          requested_department_id: body.requested_department_id,
          approval_status: "pending",
          is_active: false,
          created_at: "2026-12-25T10:00:00Z",
        },
      },
      { status: 201 }
    );
  }),
  http.get("/api/complaints/my", () => HttpResponse.json([])),
  http.get("/api/auth/me", () =>
    HttpResponse.json({
      id: 10,
      full_name: "Alice Student",
      email: "student@college.edu",
      role: "student",
      department_id: null,
      approval_status: "approved",
      is_active: true,
      created_at: "2026-12-25T10:00:00Z",
    })
  )
);

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("Stage 2: Auth, SessionStorage & Role-Based Routing", () => {
  it("redirects unauthenticated users to login and prevents localStorage token storage", async () => {
    window.history.pushState({}, "", "/admin");
    render(<App />);

    expect(await screen.findByText(/sign in to scms/i)).toBeInTheDocument();
    expect(localStorage.getItem("scms_session_token")).toBeNull();
  });

  it("shows pending approval error when pending staff attempts login", async () => {
    const user = userEvent.setup();
    window.history.pushState({}, "", "/login");
    render(<App />);

    await user.type(await screen.findByLabelText(/email address/i), "pending@college.edu");
    await user.type(screen.getByLabelText(/password/i), "Password123!");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText(/pending admin approval/i)).toBeInTheDocument();
  });

  it("logs in student via sessionStorage and blocks student from admin routes", async () => {
    const user = userEvent.setup();
    window.history.pushState({}, "", "/login");
    render(<App />);

    await user.type(await screen.findByLabelText(/email address/i), "student@college.edu");
    await user.type(screen.getByLabelText(/password/i), "Password123!");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByRole("heading", { name: /student overview/i })).toBeInTheDocument();
    expect(sessionStorage.getItem("scms_session_token")).toBe("session-jwt-student");
    expect(localStorage.getItem("scms_session_token")).toBeNull();

    // Navigating to /admin should hit RoleGuard -> /unauthorized
    window.history.pushState({}, "", "/admin");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await waitFor(() => {
      expect(screen.getByText(/access restricted/i)).toBeInTheDocument();
    });
  });

  it("submits staff registration request with public department dropdown", async () => {
    const user = userEvent.setup();
    window.history.pushState({}, "", "/register/staff");
    render(<App />);

    expect(await screen.findByRole("option", { name: "IT Support" })).toBeInTheDocument();
    await user.type(screen.getByLabelText(/full name/i), "Sam Staff");
    await user.type(screen.getByLabelText(/email address/i), "sam@college.edu");
    await user.selectOptions(screen.getByLabelText(/requested department/i), "1");
    await user.type(screen.getByLabelText(/^password/i), "StaffPass123!");
    await user.type(screen.getByLabelText(/confirm password/i), "StaffPass123!");
    await user.click(screen.getByRole("button", { name: /submit staff request/i }));

    expect(await screen.findByText(/staff request pending approval/i)).toBeInTheDocument();
    expect(sessionStorage.getItem("scms_session_token")).toBeNull();
  });
});
