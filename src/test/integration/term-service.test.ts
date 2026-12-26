import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { term } from "@/server/db/schema";
import { inArray } from "drizzle-orm";
import type { ITermService } from "@/server/services/entity/termService";
import {
  createTestScope,
  type ITestServiceScope,
} from "../helpers/test-service-scope";

describe("TermService", () => {
  let scope: ITestServiceScope;
  let termService: ITermService;
  let createdTermIds: string[] = [];

  beforeEach(() => {
    scope = createTestScope();
    scope.mockSession.setAsAdmin();
    termService = scope.resolve<ITermService>("termService");
  });

  afterEach(async () => {
    if (createdTermIds.length > 0) {
      await scope.db.delete(term).where(inArray(term.id, createdTermIds));
      createdTermIds = [];
    }
    scope.dispose();
  });

  describe("getAllTerms", () => {
    it("should return empty array when no terms exist", async () => {
      const result = await termService.getAllTerms();

      expect(result).toEqual([]);
    });

    it("should return all terms", async () => {
      const termId = await termService.createTerm({
        name: "Fall 2024",
        startDate: "2024-09-01",
        endDate: "2024-12-15",
        holidays: [],
      });
      createdTermIds.push(termId);

      const result = await termService.getAllTerms();

      expect(result).toHaveLength(1);
      expect(result[0]?.name).toBe("Fall 2024");
    });

    it("should return the most recent terms first", async () => {
      const termInputs = [
        {
          name: "Fall 2025",
          startDate: "2025-09-01",
          endDate: "2025-12-15",
          holidays: [],
        },
        {
          name: "Spring 2026",
          startDate: "2026-05-01",
          endDate: "2026-08-15",
          holidays: [],
        },
        {
          name: "Winter 2026",
          startDate: "2026-01-01",
          endDate: "2026-04-15",
          holidays: [],
        },
      ];

      for (const input of termInputs) {
        createdTermIds.push(await termService.createTerm(input));
      }

      const result = await termService.getAllTerms();

      expect(result.map((term) => term.name)).toEqual([
        "Spring 2026",
        "Winter 2026",
        "Fall 2025",
      ]);
    });
  });

  describe("createTerm", () => {
    it("should create a term with holidays", async () => {
      const termId = await termService.createTerm({
        name: "Winter 2025",
        startDate: "2025-01-06",
        endDate: "2025-04-15",
        holidays: [{ startsOn: "2025-02-17", endsOn: "2025-02-21" }],
      });
      createdTermIds.push(termId);

      expect(termId).toBeDefined();

      const fetchedTerm = await termService.getTerm(termId);
      expect(fetchedTerm.name).toBe("Winter 2025");
      expect(fetchedTerm.holidays).toHaveLength(1);
    });

    it.each([
      ["ends before it starts", "2025-04-15", "2025-01-06"],
      ["ends the day it starts", "2025-01-06", "2025-01-06"],
    ])("should reject a term that %s", async (_, startDate, endDate) => {
      await expect(
        termService.createTerm({
          name: "Inverted",
          startDate,
          endDate,
          holidays: [],
        }),
      ).rejects.toThrow("A term's end date must be after its start date.");
    });
  });

  describe("updateTerm", () => {
    it("should publish alongside an edit and keep it published on later saves", async () => {
      const termId = await termService.createTerm({
        name: "Fall 2025",
        startDate: "2025-09-02",
        endDate: "2025-12-12",
        holidays: [],
      });
      createdTermIds.push(termId);
      const edit = {
        id: termId,
        addedHolidays: [],
        updatedHolidays: [],
        deletedHolidays: [],
      };

      await termService.updateTerm({
        ...edit,
        name: "Fall 2025 A",
        published: true,
      });
      expect((await termService.getTerm(termId)).published).toBe(true);

      await termService.updateTerm({ ...edit, name: "Fall 2025 B" });
      const result = await termService.getTerm(termId);
      expect(result.name).toBe("Fall 2025 B");
      expect(result.published).toBe(true);
    });

    it("should reject an end date before the stored start date", async () => {
      const termId = await termService.createTerm({
        name: "Spring 2025",
        startDate: "2025-01-06",
        endDate: "2025-04-15",
        holidays: [],
      });
      createdTermIds.push(termId);

      await expect(
        termService.updateTerm({
          id: termId,
          name: "Spring 2025",
          endDate: "2025-01-01",
          addedHolidays: [],
          updatedHolidays: [],
          deletedHolidays: [],
        }),
      ).rejects.toThrow("A term's end date must be after its start date.");
    });
  });

  describe("deleteTerm", () => {
    it("should delete a term", async () => {
      const termId = await termService.createTerm({
        name: "To Delete",
        startDate: "2025-01-01",
        endDate: "2025-04-01",
        holidays: [],
      });

      await termService.deleteTerm(termId);

      const terms = await termService.getAllTerms();
      expect(terms).toHaveLength(0);
    });

    it("should throw when deleting non-existent term", async () => {
      await expect(termService.deleteTerm("non-existent-id")).rejects.toThrow();
    });
  });

  describe("getTerm", () => {
    it("should return a specific term by id", async () => {
      const termId = await termService.createTerm({
        name: "Spring 2025",
        startDate: "2025-03-01",
        endDate: "2025-06-15",
        holidays: [],
      });
      createdTermIds.push(termId);

      const result = await termService.getTerm(termId);

      expect(result.id).toBe(termId);
      expect(result.name).toBe("Spring 2025");
    });

    it("should throw when term not found", async () => {
      await expect(termService.getTerm("non-existent-id")).rejects.toThrow();
    });
  });

  describe("publishTerm", () => {
    it("should publish a term", async () => {
      const termId = await termService.createTerm({
        name: "Publish Test",
        startDate: "2026-01-01",
        endDate: "2026-04-01",
        holidays: [],
      });
      createdTermIds.push(termId);

      const before = await termService.getTerm(termId);
      expect(before.published).toBe(false);

      await termService.publishTerm(termId);

      const after = await termService.getTerm(termId);
      expect(after.published).toBe(true);
    });

    it("should throw when publishing non-existent term", async () => {
      await expect(
        termService.publishTerm("non-existent-id"),
      ).rejects.toThrow();
    });
  });

  describe("unpublishTerm", () => {
    it("should unpublish a published term", async () => {
      const termId = await termService.createTerm({
        name: "Unpublish Test",
        startDate: "2026-01-01",
        endDate: "2026-04-01",
        holidays: [],
      });
      createdTermIds.push(termId);

      await termService.publishTerm(termId);
      await termService.unpublishTerm(termId);

      const result = await termService.getTerm(termId);
      expect(result.published).toBe(false);
    });
  });

  describe("published visibility", () => {
    it("should default new terms to unpublished", async () => {
      const termId = await termService.createTerm({
        name: "Default Unpublished",
        startDate: "2026-01-01",
        endDate: "2026-04-01",
        holidays: [],
      });
      createdTermIds.push(termId);

      const result = await termService.getTerm(termId);
      expect(result.published).toBe(false);
    });

    it("should create a term as published when requested", async () => {
      const termId = await termService.createTerm({
        name: "Created Published",
        startDate: "2026-01-01",
        endDate: "2026-04-01",
        holidays: [],
        published: true,
      });
      createdTermIds.push(termId);

      const result = await termService.getTerm(termId);
      expect(result.published).toBe(true);
    });

    it("admin should see unpublished terms in getAllTerms", async () => {
      const termId = await termService.createTerm({
        name: "Admin Visible",
        startDate: "2026-01-01",
        endDate: "2026-04-01",
        holidays: [],
      });
      createdTermIds.push(termId);

      const result = await termService.getAllTerms();
      expect(result.some((t) => t.id === termId)).toBe(true);
    });

    it("volunteer should not see unpublished terms in getAllTerms", async () => {
      const termId = await termService.createTerm({
        name: "Volunteer Hidden",
        startDate: "2026-01-01",
        endDate: "2026-04-01",
        holidays: [],
      });
      createdTermIds.push(termId);

      scope.mockSession.setAsVolunteer();

      const result = await termService.getAllTerms();
      expect(result.some((t) => t.id === termId)).toBe(false);
    });

    it("volunteer should see published terms in getAllTerms", async () => {
      const termId = await termService.createTerm({
        name: "Volunteer Visible",
        startDate: "2026-01-01",
        endDate: "2026-04-01",
        holidays: [],
      });
      createdTermIds.push(termId);
      await termService.publishTerm(termId);

      scope.mockSession.setAsVolunteer();

      const result = await termService.getAllTerms();
      expect(result.some((t) => t.id === termId)).toBe(true);
    });

    it("volunteer should not see unpublished term via getTerm", async () => {
      const termId = await termService.createTerm({
        name: "Hidden by ID",
        startDate: "2026-01-01",
        endDate: "2026-04-01",
        holidays: [],
      });
      createdTermIds.push(termId);

      scope.mockSession.setAsVolunteer();

      await expect(termService.getTerm(termId)).rejects.toThrow();
    });

    it("volunteer getCurrentTerm should skip unpublished terms", async () => {
      const unpublishedId = await termService.createTerm({
        name: "Unpublished Current",
        startDate: "2020-01-01",
        endDate: "2030-12-31",
        holidays: [],
      });
      createdTermIds.push(unpublishedId);

      const publishedId = await termService.createTerm({
        name: "Published Past",
        startDate: "2020-01-01",
        endDate: "2020-06-30",
        holidays: [],
      });
      createdTermIds.push(publishedId);
      await termService.publishTerm(publishedId);

      scope.mockSession.setAsVolunteer();

      const current = await termService.getCurrentTerm();
      expect(current?.id).not.toBe(unpublishedId);
      if (current) {
        expect(current.published).toBe(true);
      }
    });
  });

  describe("getCurrentTerm", () => {
    const create = async (name: string, startDate: string, endDate: string) => {
      const id = await termService.createTerm({
        name,
        startDate,
        endDate,
        holidays: [],
      });
      createdTermIds.push(id);
      return id;
    };
    const currentOn = async (date: string) =>
      (await termService.getCurrentTerm(Temporal.PlainDate.from(date)))?.name;

    it("prefers the term in progress, then the next to start, then the last to end", async () => {
      // null rather than undefined, which React Query would treat as an error.
      expect(
        await termService.getCurrentTerm(Temporal.PlainDate.from("2026-10-01")),
      ).toBeNull();

      await create("Fall", "2026-09-01", "2026-12-15");
      await create("Spring", "2027-01-10", "2027-04-30");
      await create("Summer", "2027-05-10", "2027-08-10");

      expect(await currentOn("2026-10-01")).toBe("Fall");
      // A term is in progress on its first and last days.
      expect(await currentOn("2027-01-10")).toBe("Spring");
      expect(await currentOn("2026-12-15")).toBe("Fall");
      // Between terms the upcoming one wins over the one that just ended.
      expect(await currentOn("2026-12-20")).toBe("Spring");
      expect(await currentOn("2025-01-01")).toBe("Fall");
      // With nothing current or upcoming, the last term still shows.
      expect(await currentOn("2027-09-01")).toBe("Summer");
    });

    it("breaks ties the same way every time", async () => {
      // Overlapping terms in progress: the one that started last wins.
      await create("Year", "2026-09-01", "2027-04-30");
      await create("Fall", "2026-09-01", "2026-12-15");
      await create("Intensive", "2026-10-01", "2026-10-31");
      expect(await currentOn("2026-10-15")).toBe("Intensive");
      // Same start: the one that ends last.
      expect(await currentOn("2026-09-15")).toBe("Year");
      // Two upcoming terms starting the same day: the one that ends last.
      await create("Spring A", "2027-06-01", "2027-07-01");
      await create("Spring B", "2027-06-01", "2027-08-01");
      expect(await currentOn("2027-05-15")).toBe("Spring B");
      // After everything: the one that ended last.
      expect(await currentOn("2027-09-01")).toBe("Spring B");
    });
  });
});
