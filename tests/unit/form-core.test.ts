import { describe, expect, it } from "vitest";
import { z } from "zod";
import { FormBase } from "../../frontend/src/forms/core/FormBase";

const schema = z.object({
  password: z.string().min(8, "Use at least 8 characters."),
  confirmPassword: z.string().min(1, "This field is required."),
}).refine((values) => values.password === values.confirmPassword, {
  path: ["confirmPassword"], message: "Passwords do not match.",
});

class Probe extends FormBase<typeof schema> {
  received: unknown[] = [];
  constructor() {
    super({ schema, args: undefined, fields: { password: { value: "" }, confirmPassword: { value: "" } } });
  }
  protected submitValid(values: z.output<typeof schema>) {
    this.received.push(values);
  }
}

describe("FormBase", () => {
  it("maps zod field and object-level issues to fields and submits only valid values", async () => {
    const form = new Probe() as Probe & { submit(): Promise<unknown>; hasError: boolean };
    form.field("password").set("short");
    form.field("confirmPassword").set("other");
    await form.submit();
    expect(form.field("password").error).toBe("Use at least 8 characters.");
    expect(form.received).toHaveLength(0);
    form.field("password").set("long-enough");
    await form.submit();
    expect(form.field("password").error).toBeNull();
    expect(form.field("confirmPassword").error).toBe("Passwords do not match.");
    form.field("confirmPassword").set("long-enough");
    await form.submit();
    expect(form.hasError).toBe(false);
    expect(form.received).toEqual([{ password: "long-enough", confirmPassword: "long-enough" }]);
  });
});

describe("FormBase field reset", () => {
  it("clears a secret after a failed submit without showing a required error", async () => {
    const form = new Probe() as Probe & { submit(): Promise<unknown> };
    form.field("password").set("long-enough");
    form.field("confirmPassword").set("long-enough");
    await form.submit();
    form.clearSecrets(["password", "confirmPassword"]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(form.field("password").value).toBe("");
    expect(form.field("password").error).toBeNull();
    expect(form.field("confirmPassword").error).toBeNull();
  });
});

const signInSchema = z.object({ email: z.string().min(1, "This field is required."), password: z.string().min(1, "This field is required.") });
class FailingSignIn extends FormBase<typeof signInSchema> {
  constructor() {
    super({ schema: signInSchema, args: undefined, fields: { email: { value: "" }, password: { value: "" } } });
  }
  protected async submitValid() {
    await Promise.resolve();
    this.clearSecrets(["password"]);
  }
}

describe("FormBase secrets cleared during submit", () => {
  it("does not report a cleared password as missing after a failed request", async () => {
    const form = new FailingSignIn() as FailingSignIn & { submit(): Promise<unknown> };
    form.field("email").set("alice");
    form.field("password").set("wrong");
    await form.submit();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(form.field("password").value).toBe("");
    expect(form.field("password").error).toBeNull();
  });
});
