import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AddUserDialog from "./AddUserDialog";
import { useLanguageStore } from "@/lib/store/languageStore";

describe("AddUserDialog (TC-BTN-07)", () => {
  beforeEach(() => {
    useLanguageStore.setState({ language: "en" });
  });

  afterEach(() => {
    useLanguageStore.setState({ language: "en" });
    vi.restoreAllMocks();
  });

  it("uses noValidate, links invalid email inline alert via aria-invalid/aria-describedby, and prevents duplicate POST /api/admin/users submits", async () => {
    let resolveFetch!: (value: Response) => void;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );

    const onOpenChange = vi.fn();
    const onCreated = vi.fn().mockResolvedValue(undefined);
    render(<AddUserDialog open={true} onOpenChange={onOpenChange} onCreated={onCreated} />);

    const emailInput = screen.getByLabelText("Email address");
    const form = emailInput.closest("form") as HTMLFormElement;
    expect(form).toHaveAttribute("novalidate");

    // Empty email submit
    fireEvent.submit(form);
    const emptyAlert = screen.getByRole("alert");
    expect(emptyAlert).toHaveTextContent("Please enter a valid email address.");
    expect(emailInput).toHaveAttribute("aria-invalid", "true");
    expect(emailInput).toHaveAttribute("aria-describedby", emptyAlert.id);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Malformed email submit
    fireEvent.change(emailInput, { target: { value: "not-an-email" } });
    expect(emailInput).not.toHaveAttribute("aria-invalid");
    fireEvent.submit(form);
    const invalidAlert = screen.getByRole("alert");
    expect(invalidAlert).toHaveTextContent("Please enter a valid email address.");
    expect(emailInput).toHaveAttribute("aria-invalid", "true");
    expect(emailInput).toHaveAttribute("aria-describedby", invalidAlert.id);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Valid email with duplicate synchronous submit
    fireEvent.change(emailInput, { target: { value: "alice@example.com" } });
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const submitBtn = screen.getByRole("button", { name: "Add User" });
    expect(submitBtn).toBeDisabled();
    expect(submitBtn).toHaveAttribute("aria-busy", "true");
    expect(submitBtn).toHaveAttribute("data-loading", "");
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();

    await act(async () => {
      resolveFetch(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
      await Promise.resolve();
    });

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onCreated).toHaveBeenCalledTimes(1);
  });
});
