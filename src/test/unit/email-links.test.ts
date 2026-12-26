import { afterAll, expect, it, vi } from "vitest";
import { renderCoverageAvailable } from "@/server/emails/templates/coverage-available";
import { renderShiftReminder } from "@/server/emails/templates/shift-reminder";
import { renderVolunteerApproved } from "@/server/emails/templates/volunteer-approved";
import { renderVolunteerReactivated } from "@/server/emails/templates/volunteer-reactivated";

vi.hoisted(() => {
  vi.stubEnv("NEURON_BASE_URL", "https://neuron.test/");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", undefined);
});

afterAll(() => {
  vi.unstubAllEnvs();
});

const shift = { className: "Yoga", shiftDate: "Monday" };
const volunteer = { volunteerName: "Alex" };

it.each([
  [
    "shift reminder",
    () => renderShiftReminder({ ...shift, shiftTime: "10 AM", shiftId: "123" }),
    "/schedule?shiftId=123",
  ],
  [
    "coverage available",
    () => renderCoverageAvailable({ ...shift, coverageRequestId: "456" }),
    "/coverage?requestId=456",
  ],
  ["volunteer approval", () => renderVolunteerApproved(volunteer), "/schedule"],
  [
    "volunteer reactivation",
    () => renderVolunteerReactivated(volunteer),
    "/schedule",
  ],
] as const)(
  "links the %s email to the configured app",
  async (_, render, path) => {
    const { html, text } = await render();
    const url = `https://neuron.test${path}`;
    expect(html).toContain(`href="${url}"`);
    expect(html).toContain('src="https://neuron.test/assets/logo.png"');
    expect(text).toContain(url);
  },
);

it("ignores NEXT_PUBLIC_APP_URL when set to a different origin", async () => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://legacy.test");
  try {
    const { html, text } = await renderVolunteerApproved(volunteer);
    expect(html).toContain('href="https://neuron.test/schedule"');
    expect(html).not.toContain("https://legacy.test");
    expect(text).toContain("https://neuron.test/schedule");
    expect(text).not.toContain("https://legacy.test");
  } finally {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", undefined);
  }
});
