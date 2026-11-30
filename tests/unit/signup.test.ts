import { it, expect } from "vitest";
import { signupInput } from "../../backend/signup.js";
import { readConfig } from "../../backend/config.js";

it("keeps the display name as typed, normalizes the email and rejects privilege/scope injection", () => {
  const input={name:"  Sergey Ivanov-Smith  ",email:"ALICE@example.com",password:"test-only-password"};
  expect(signupInput.parse(input)).toMatchObject({name:"Sergey Ivanov-Smith",email:"alice@example.com"});
  expect(signupInput.parse({...input,name:"Ana María"}).name).toBe("Ana María");
  for(const override of [{name:""},{name:"   "},{name:"x".repeat(81)},{name:"bad\u0000name"},{username:"alice"},
    {password:"short"},{email:"invalid"},
    {enterprise_ref:"enterprises/other"},{client:{external_id:"spoof"}},{first_user:{email:"other@example.com"}},
    {role_ref:"roles/other"},{scope_ref:"clients/other"},{subject:"arbitrary"}])
    expect(signupInput.safeParse({...input,...override}).success).toBe(false);
});
it("keeps signup off until explicitly configured without changing existing login", () => {
  expect(readConfig({}).signup).toBeUndefined();
  expect(()=>readConfig({SIGNUP_ENABLED:"true"})).toThrow();
  expect(()=>readConfig({SIGNUP_ENABLED:"yes"})).toThrow();
  expect(readConfig({SIGNUP_CLIENT_SECRET:"unused-secret"}).signup).toBeUndefined();
});
