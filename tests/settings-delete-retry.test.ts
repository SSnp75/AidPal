import { beforeEach, describe, it, expect, vi } from "vitest";
import { deleteMyAccount } from "@/app/settings/actions";
import { createClient } from "@/lib/supabase/server";

// deleteMyAccount removes storage files before the delete_my_account RPC. A retry after the RPC
// failed must still succeed, because the files from the first attempt are already gone.

vi.mock("@/lib/supabase/config", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));

const PATHS = [
  { bucket: "media", path: "u1/a.jpg" },
  { bucket: "media", path: "u1/b.jpg" },
];

let files: Set<string>;
let rpcResults: { error: { code: string; message: string } | null }[];
const signOut = vi.fn();
const rpc = vi.fn();

function fakeClient(removeLimit = Infinity) {
  return {
    rpc: (name: string) => {
      if (name === "my_storage_paths") {
        return Promise.resolve({ data: PATHS.filter((p) => files.has(p.path)), error: null });
      }
      rpc(name);
      const next = rpcResults.shift() ?? { error: null };
      return Promise.resolve(next);
    },
    storage: {
      from: () => ({
        exists: async (path: string) => ({ data: files.has(path), error: null }),
        remove: async (paths: string[]) => {
          const removed = paths.filter((p) => files.has(p)).slice(0, removeLimit);
          for (const p of removed) files.delete(p);
          return { data: removed.map((name) => ({ name })), error: null };
        },
      }),
    },
    auth: { signOut },
  };
}

function form(confirm: string): FormData {
  const fd = new FormData();
  fd.set("confirm", confirm);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  files = new Set(["u1/a.jpg", "u1/b.jpg"]);
  rpcResults = [{ error: { code: "XX000", message: "network down" } }, { error: null }];
  vi.mocked(createClient).mockResolvedValue(fakeClient() as never);
});

describe("deleteMyAccount retry", () => {
  it("succeeds on a second call after the first call removed the files and the RPC failed", async () => {
    const first = await deleteMyAccount(null, form("DELETE"));
    expect(first).toEqual({
      ok: false,
      error: "Could not delete your account. Try again.",
    });
    expect(files.size).toBe(0);

    await expect(deleteMyAccount(null, form("DELETE"))).rejects.toThrow("NEXT_REDIRECT");
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("still reports a shortfall when a file that exists is not removed", async () => {
    vi.mocked(createClient).mockResolvedValue(fakeClient(1) as never);
    const result = await deleteMyAccount(null, form("DELETE"));
    expect(result).toEqual({
      ok: false,
      error: "Could not remove your uploaded files. Your account was not deleted. Try again.",
    });
    expect(rpc).not.toHaveBeenCalledWith("delete_my_account");
  });
});
