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

export function signupProblems({ name, email, password }: SignupInput): SignupProblems {
  const problems: SignupProblems = {};
  const nameLength = [...name.trim()].length;
  if (nameLength === 0) problems.name = "missing";
  else if (nameLength > NAME_MAX_LENGTH) problems.name = "long";
  const address = normalizeEmail(email);
  if (address.length > EMAIL_MAX_LENGTH || !EMAIL.test(address)) problems.email = "invalid";
  if ([...password].length < PASSWORD_MIN_LENGTH) problems.password = "short";
  return problems;
}
