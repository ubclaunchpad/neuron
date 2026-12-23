import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { randomUUID } from "node:crypto";
import { UpdateTermInput } from "@/models/api/term";
import { term, course } from "@/server/db/schema";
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

    it("rolls back creation when inserting a holiday fails", async () => {
      const name = randomUUID();
      await expect(
        termService.createTerm({
          name,
          startDate: "2026-01-01",
          endDate: "2026-04-01",
          holidays: [{ startsOn: "2026-03-01", endsOn: "2026-02-01" }],
        }),
      ).rejects.toMatchObject({
        cause: { constraint_name: "chk_blackout_range_valid" },
      });
      expect(
        (await termService.getAllTerms()).some((t) => t.name === name),
      ).toBe(false);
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
    async function withHoliday() {
      const id = await termService.createTerm({
        name: randomUUID(),
        startDate: "2026-01-01",
        endDate: "2026-04-01",
        holidays: [{ startsOn: "2026-02-01", endsOn: "2026-02-07" }],
      });
      createdTermIds.push(id);
      return termService.getTerm(id);
    }

    it("rejects foreign, duplicate and overlapping holiday IDs atomically", async () => {
      const original = await withHoliday();
      const other = await withHoliday();
      const { id } = original.holidays[0]!;
      const foreign = other.holidays[0]!.id;
      const change = { id, endsOn: "2026-02-08" };
      for (const edits of [
        { updatedHolidays: [change, { ...change, id: foreign }] },
        { deletedHolidays: [id, foreign] },
        { updatedHolidays: [change, change] },
        { deletedHolidays: [id, id] },
        { updatedHolidays: [change], deletedHolidays: [id] },
      ]) {
        await expect(
          termService.updateTerm(
            UpdateTermInput.parse({
              id: original.id,
              name: "Rejected",
              ...edits,
            }),
          ),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      }
      expect(await termService.getTerm(original.id)).toEqual(original);
      expect(await termService.getTerm(other.id)).toEqual(other);
    });

    it("allows unchanged calendar fields on save and publish but rejects actual edits", async () => {
      const original = await withHoliday();
      const holiday = original.holidays[0]!;
      await scope.db.insert(course).values({
        termId: original.id,
        name: "Published",
        category: "literacy",
        published: true,
      });
      const save = UpdateTermInput.parse({
        id: original.id,
        name: "Renamed",
        published: true,
        startDate: original.startDate,
        endDate: original.endDate,
        updatedHolidays: [holiday],
      });
      await termService.updateTerm(save);
      await termService.updateTerm({
        ...save,
        updatedHolidays: [{ id: holiday.id }],
      });
      for (const edits of [
        { startDate: "2026-01-02" },
        { endDate: "2026-04-02" },
        { addedHolidays: [{ startsOn: "2026-03-01", endsOn: "2026-03-02" }] },
        { updatedHolidays: [{ id: holiday.id, endsOn: "2026-02-08" }] },
        { updatedHolidays: [], deletedHolidays: [holiday.id] },
      ]) {
        await expect(
          termService.updateTerm({ ...save, name: "Rejected", ...edits }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      }
      expect(await termService.getTerm(original.id)).toEqual({
        ...original,
        name: "Renamed",
        published: true,
      });
    });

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
});
