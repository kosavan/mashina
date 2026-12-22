import { afterEach, expect, test, vi } from "vitest";
import { confirmAction } from "./confirmAction";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function setup(mode: string, supported: boolean) {
  vi.stubEnv("MODE", mode);
  const confirm = vi.fn(() => true);
  const showConfirm =
    vi.fn<(text: string, done: (ok: boolean) => void) => void>();
  const WebApp = {
    initData: "present",
    showConfirm,
    isVersionAtLeast: () => supported,
  };
  vi.stubGlobal("window", { confirm, Telegram: { WebApp } });
  return { confirm, showConfirm, accept: vi.fn() };
}

test.each([
  ["production", true],
  ["telegram", false],
] as const)(
  "browser confirmation in %s stays synchronous",
  (mode, supported) => {
    const { accept, confirm, showConfirm } = setup(mode, supported);
    confirmAction("Discard?", accept);
    expect(accept).toHaveBeenCalledOnce();
    confirm.mockReturnValue(false);
    confirmAction("Discard?", accept);
    expect(accept).toHaveBeenCalledOnce();
    expect(showConfirm).not.toHaveBeenCalled();
  },
);

test("Telegram waits for approval and ignores duplicate prompts", () => {
  const { accept, confirm, showConfirm } = setup("telegram", true);
  confirmAction("Discard?", accept);
  confirmAction("Discard?", accept);
  expect(showConfirm).toHaveBeenCalledOnce();
  expect(accept).not.toHaveBeenCalled();
  showConfirm.mock.calls[0][1](false);
  expect(accept).not.toHaveBeenCalled();
  confirmAction("Delete?", accept);
  showConfirm.mock.calls[1][1](true);
  expect(accept).toHaveBeenCalledOnce();
  expect(confirm).not.toHaveBeenCalled();
});

test("a rejected popup leaves the form open and allows a second attempt", () => {
  const { accept, confirm, showConfirm } = setup("telegram", true);
  showConfirm.mockImplementationOnce(() => {
    throw new Error("Popup already open");
  });
  confirmAction("Discard?", accept);
  expect(accept).not.toHaveBeenCalled();
  expect(confirm).not.toHaveBeenCalled();
  confirmAction("Discard?", accept);
  showConfirm.mock.calls[1][1](true);
  expect(accept).toHaveBeenCalledOnce();
});
