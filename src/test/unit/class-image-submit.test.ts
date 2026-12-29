import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ShiftImpact } from "@/models/api/schedule";
import type { SingleClass } from "@/models/class";
import type { ClassFormValues } from "@/components/classes/edit/schema";
import { classToFormValues } from "@/components/classes/edit/utils";
import { ClassEditView } from "@/components/classes/edit/class-edit-view";
import { useClassUpsert } from "@/components/classes/edit/hooks/use-class-upsert";

const mocks = vi.hoisted(() => ({
  byId: vi.fn(),
  previewClass: vi.fn(),
  review: vi.fn(),
  uploadImage: vi.fn(),
  createClass: vi.fn(),
  updateClass: vi.fn(),
  publishClass: vi.fn(),
  refresh: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock("@ebay/nice-modal-react", () => ({
  default: { create: (component: unknown) => component, show: mocks.review },
}));
vi.mock("@/hooks/use-image-upload", () => ({
  useImageUpload: () => ({ uploadImage: mocks.uploadImage }),
}));
vi.mock("@/components/classes/edit/hooks/use-class-mutations", () => ({
  useClassMutations: () => mocks,
}));
vi.mock("@/components/classes/use-refresh-class-queries", () => ({
  useRefreshClassQueries: () => mocks.refresh,
}));
vi.mock("nuqs", () => ({
  parseAsString: {},
  useQueryState: (key: string) => [key === "class" ? "existing-class" : null],
}));
vi.mock("@/trpc/client", () => ({
  clientApi: {
    class: { byId: { useQuery: mocks.byId } },
    term: { current: { useQuery: () => ({}) } },
  },
}));
vi.mock("@/components/classes/edit/class-form-shell", () => ({
  ClassEditShell: ({
    editingClass,
    isLoading,
  }: {
    editingClass?: SingleClass;
    isLoading: boolean;
  }) => (isLoading ? "Loading" : `Revision ${editingClass?.revision}`),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: mocks }));

const editingClass: SingleClass = {
  revision: 0,
  id: "existing-class",
  termId: "term",
  name: "Original name",
  description: undefined,
  location: undefined,
  locationType: undefined,
  category: "Exercise",
  subcategory: undefined,
  image: "existing-cover.webp",
  published: false,
  lowerLevel: null,
  upperLevel: null,
  schedules: [],
  createdAt: Temporal.Instant.from("2026-01-01T00:00:00Z"),
  updatedAt: Temporal.Instant.from("2026-01-01T00:00:00Z"),
};
const formImage = classToFormValues(editingClass, {
  filesBaseUrl: "https://files.example.test",
  filesBucket: "neuron",
}).image;

function values(image: ClassFormValues["image"]): ClassFormValues {
  return { name: "Changed name", category: "Exercise", image };
}

// Render only to obtain the real hook's submit closure and in-flight ref.
// These tests exercise submission orchestration, not effects or UI rendering.
function setup(editing?: SingleClass) {
  let result!: ReturnType<typeof useClassUpsert>;
  function Harness() {
    result = useClassUpsert({ editingClass: editing, termId: "term" });
    return null;
  }
  renderToString(createElement(Harness));
  return result;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.uploadImage.mockResolvedValue("new-cover.webp");
  mocks.createClass.mockResolvedValue("created-class");
});

it("opens an editor only after a fresh revision arrives, even with cached draft data", () => {
  mocks.byId
    .mockReturnValueOnce({ data: editingClass, isFetchedAfterMount: false })
    .mockReturnValueOnce({
      data: editingClass,
      isFetchedAfterMount: true,
      isError: true,
    })
    .mockReturnValue({
      data: { ...editingClass, published: true, revision: 1 },
      isFetchedAfterMount: true,
    });
  const render = () => renderToString(createElement(ClassEditView));
  expect(render()).toBe("Loading");
  expect(mocks.byId).toHaveBeenCalledWith(
    { classId: editingClass.id },
    expect.objectContaining({ staleTime: 0 }),
  );
  expect(render()).toBe("Loading");
  expect(render()).toBe("Revision 1");
});

const impactOf = (...dates: string[]): ShiftImpact => ({
  activity: [],
  notifies: true,
  changes: dates.length
    ? [
        {
          kind: "cancel",
          label: "Mondays weekly, 10–11AM",
          shifts: dates.map((date) => ({
            date,
            openRequests: 0,
            coveredBy: [],
            attendance: 0,
          })),
        },
      ]
    : [],
});

it("uses the server impact to skip empty reviews", async () => {
  const submit = () =>
    setup({ ...editingClass, published: true }).onSubmit(
      {
        ...values(null),
        updatedSchedules: [{ id: "schedule", preferredVolunteerCount: 3 }],
      },
      false,
      true,
    );
  mocks.previewClass.mockResolvedValueOnce(impactOf());
  await submit();
  expect(mocks.review).not.toHaveBeenCalled();
  expect(mocks.updateClass).toHaveBeenCalledOnce();
  const impact = impactOf("2099-09-15");
  mocks.previewClass.mockResolvedValueOnce(impact);
  await submit();
  expect(mocks.review).toHaveBeenCalledWith(expect.anything(), {
    impact,
  });
});

describe.each([false, true])("class images with publish=%s", (publish) => {
  it("preserves an existing storage key when the form contains its display URL", async () => {
    const data = values(formImage);
    await setup(editingClass).onSubmit(data, publish, true);

    expect(mocks.uploadImage).not.toHaveBeenCalled();
    expect(mocks.updateClass).toHaveBeenCalledWith({
      ...data,
      id: editingClass.id,
      revision: editingClass.revision,
      image: editingClass.image,
    });
    expect(data.image).toBe(formImage);
    expect(mocks.publishClass).toHaveBeenCalledTimes(publish ? 1 : 0);
    if (publish) {
      expect(mocks.publishClass).toHaveBeenCalledWith({
        classId: editingClass.id,
      });
    }
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });

  it.each(["create", "edit"])(
    "uploads a selected blob before %s",
    async (mode) => {
      const data = values("blob:new-selection");
      const editing = mode === "edit";
      await setup(editing ? editingClass : undefined).onSubmit(
        data,
        publish,
        true,
      );

      expect(mocks.uploadImage).toHaveBeenCalledExactlyOnceWith(data.image);
      const mutation = editing ? mocks.updateClass : mocks.createClass;
      expect(mutation).toHaveBeenCalledWith(
        expect.objectContaining({ image: "new-cover.webp" }),
      );
      expect(mutation.mock.invocationCallOrder[0]).toBeGreaterThan(
        mocks.uploadImage.mock.invocationCallOrder[0]!,
      );
      expect(data.image).toBe("blob:new-selection");
      expect(mocks.publishClass).toHaveBeenCalledTimes(publish ? 1 : 0);
      if (publish) {
        expect(mocks.publishClass).toHaveBeenCalledWith({
          classId: editing ? editingClass.id : "created-class",
        });
        expect(mocks.publishClass.mock.invocationCallOrder[0]).toBeGreaterThan(
          mutation.mock.invocationCallOrder[0]!,
        );
      }
    },
  );

  it("sends null for explicit removal", async () => {
    await setup(editingClass).onSubmit(values(null), publish, true);
    expect(mocks.uploadImage).not.toHaveBeenCalled();
    expect(mocks.updateClass).toHaveBeenCalledWith(
      expect.objectContaining({ image: null }),
    );
  });

  it("leaves an omitted image unchanged in a partial edit", async () => {
    await setup(editingClass).onSubmit({ name: "Changed" }, publish, true);
    expect(mocks.uploadImage).not.toHaveBeenCalled();
    expect(mocks.updateClass).toHaveBeenCalledWith({
      id: editingClass.id,
      revision: editingClass.revision,
      name: "Changed",
    });
  });

  it("creates without an image when none is selected", async () => {
    await setup().onSubmit(values(null), publish, true);
    expect(mocks.uploadImage).not.toHaveBeenCalled();
    expect(mocks.createClass).toHaveBeenCalledWith(
      expect.objectContaining({ image: undefined }),
    );
  });
});

it.each(["create", "edit"])(
  "allows retry after an upload failure on %s",
  async (mode) => {
    const hook = setup(mode === "edit" ? editingClass : undefined);
    const data = values("blob:new-selection");
    mocks.uploadImage.mockRejectedValueOnce(new Error("Upload failed"));

    await hook.onSubmit(data, true, true);
    expect(mocks.error).toHaveBeenCalledWith("Upload failed");
    expect(mocks.createClass).not.toHaveBeenCalled();
    expect(mocks.updateClass).not.toHaveBeenCalled();
    expect(mocks.publishClass).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();

    await hook.onSubmit(data, true, true);
    expect(mocks.uploadImage).toHaveBeenCalledTimes(2);
    expect(mocks.publishClass).toHaveBeenCalledOnce();
    expect(mocks.refresh).toHaveBeenCalledOnce();
  },
);

it("retries a failed update without uploading the existing cover", async () => {
  const hook = setup(editingClass);
  mocks.updateClass.mockRejectedValueOnce(new Error("Save failed"));
  await hook.onSubmit(values(formImage), true, true);
  expect(mocks.publishClass).not.toHaveBeenCalled();
  await hook.onSubmit(values(formImage), true, true);
  expect(mocks.uploadImage).not.toHaveBeenCalled();
  expect(mocks.updateClass).toHaveBeenCalledTimes(2);
  expect(mocks.publishClass).toHaveBeenCalledOnce();
});

it("does not create or upload again after saving a draft whose publish fails", async () => {
  const hook = setup();
  mocks.publishClass.mockRejectedValueOnce(new Error("Publish failed"));
  await hook.onSubmit(values("blob:new-selection"), true, true);
  expect(mocks.error).toHaveBeenCalledWith(
    "Draft saved, but it couldn't be published. Open the draft to try again.",
    { description: "Publish failed" },
  );
  await hook.onSubmit(values("blob:new-selection"), true, true);
  expect(mocks.uploadImage).toHaveBeenCalledOnce();
  expect(mocks.createClass).toHaveBeenCalledOnce();
  expect(mocks.publishClass).toHaveBeenCalledOnce();
  expect(mocks.refresh).toHaveBeenCalledOnce();
});

it("publishes a clean draft without an update or upload", async () => {
  await setup(editingClass).onSubmit(values(formImage), true, false);
  expect(mocks.uploadImage).not.toHaveBeenCalled();
  expect(mocks.updateClass).not.toHaveBeenCalled();
  expect(mocks.publishClass).toHaveBeenCalledWith({ classId: editingClass.id });
});

it("keeps an edit through a preview error, backing out, and a stale save before retrying", async () => {
  const { onSubmit } = setup({ ...editingClass, published: true });
  const data = {
    ...values("blob:edited"),
    endedSchedules: [{ id: "schedule", after: "2099-10-01" }],
  };
  const impact = impactOf("2099-10-08");
  mocks.previewClass
    .mockRejectedValueOnce(new Error("Coverage exists"))
    .mockResolvedValue(impact);
  mocks.review.mockResolvedValueOnce(false).mockResolvedValue(true);
  mocks.updateClass.mockRejectedValueOnce(new Error("Review again"));
  const save = () => onSubmit(data, false, true);
  await save();
  await save();
  expect(mocks.updateClass).not.toHaveBeenCalled();
  expect(mocks.uploadImage).not.toHaveBeenCalled();
  await save();
  expect(mocks.refresh).not.toHaveBeenCalled();
  expect(data.image).toBe("blob:edited");
  await save();
  expect(mocks.previewClass).toHaveBeenCalledTimes(4);
  expect(mocks.updateClass).toHaveBeenLastCalledWith({
    ...data,
    id: editingClass.id,
    revision: 0,
    image: "new-cover.webp",
    reviewed: impact,
  });
  expect(mocks.refresh).toHaveBeenCalledOnce();
});
