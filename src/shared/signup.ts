/** What signing up with email takes; the server and the form check the same things. */

export const NAME_MAX_LENGTH = 30;
export const PASSWORD_MIN_LENGTH = 8;
const EMAIL_MAX_LENGTH = 254;
/** Nothing that could make one field name several recipients of a mail. */
const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/;

export interface SignupInput {
  name: string;
  email: string;
  password: string;
}

export interface SignupProblems {
  name?: "missing" | "long";
  email?: "invalid";
  password?: "short";
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function isEmail(email: string): boolean {
  const address = normalizeEmail(email);
  return address.length <= EMAIL_MAX_LENGTH && EMAIL.test(address);
}

export const isPassword = (password: string) => [...password].length >= PASSWORD_MIN_LENGTH;

/** What is wrong with a name, not counting spaces around it. */
export function nameProblem(name: string): SignupProblems["name"] {
  const length = [...name.trim()].length;
  if (length === 0) return "missing";
  return length > NAME_MAX_LENGTH ? "long" : undefined;
}

export function signupProblems({ name, email, password }: SignupInput): SignupProblems {
  const problems: SignupProblems = {};
  const problem = nameProblem(name);
  if (problem) problems.name = problem;
  if (!isEmail(email)) problems.email = "invalid";
  if (!isPassword(password)) problems.password = "short";
  return problems;
}
