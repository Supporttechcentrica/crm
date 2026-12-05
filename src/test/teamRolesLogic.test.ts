import { describe, expect, it } from "vitest";
import { ApiError } from "../shared/api/httpClient";
import { retrySeconds, teamErrorText } from "../features/admin/teamRolesLogic";

describe("team error logic", () => {
  it("shows a request id and retry delay only when the API supplies them", () => {
    const throttled = new ApiError({
      status: 429,
      message: "Slow down.",
      requestId: "request-123",
      retryAfterSeconds: 15,
    });
    expect(teamErrorText(throttled)).toBe(
      "You've made too many requests. Wait a moment and try again.",
    );
    expect(retrySeconds(throttled)).toBe(15);
    expect(
      teamErrorText(new ApiError({ status: 403, message: "Denied." })),
    ).toBe("You don't have permission to complete this action.");
    expect(teamErrorText(new Error("Local failure."))).toBe("Local failure.");
    expect(retrySeconds(new ApiError({ status: 429 }))).toBe(1);
    expect(retrySeconds(new ApiError({ status: 403 }))).toBe(0);
    expect(teamErrorText("unexpected")).toBe(
      "The request could not be completed.",
    );
  });
});
