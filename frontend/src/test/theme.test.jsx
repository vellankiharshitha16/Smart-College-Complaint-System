import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "../context/ThemeContext";
import { ThemeSelector } from "../components/common/ThemeSelector";
import { SeverityBadge, StatusBadge } from "../components/complaints/Badges";

describe("Stage 1: Design System & Theme", () => {
  it("supports Light, Dark, and System theme modes with persistence", async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ThemeSelector />
      </ThemeProvider>
    );

    const darkBtn = screen.getByRole("button", { name: /dark/i });
    const lightBtn = screen.getByRole("button", { name: /light/i });
    const systemBtn = screen.getByRole("button", { name: /system/i });

    await user.click(darkBtn);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("scms_theme")).toBe("dark");

    await user.click(lightBtn);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem("scms_theme")).toBe("light");

    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: true,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    await user.click(systemBtn);
    expect(localStorage.getItem("scms_theme")).toBe("system");
  });

  it("renders severity and status badges cleanly", () => {
    render(
      <div>
        <SeverityBadge severity="Critical" safetyFlagged />
        <StatusBadge status="Under Review" />
      </div>
    );
    expect(screen.getByText("Critical")).toBeInTheDocument();
    expect(screen.getByText("Under Review")).toBeInTheDocument();
  });
});
