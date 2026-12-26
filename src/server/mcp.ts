/**
 * The MCP server: what a connected AI assistant can read and change. It acts as the creator
 * who let it in, but never as the administrator, so others' private quizzes reach no AI
 * company and nobody else's quiz is changed.
 */
import { McpServer, createMcpHandler } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { describeProblem } from "../client/describeProblem";
import { texts } from "../client/texts";
import type { User } from "../shared/api";
import { DEFAULT_TIME_LIMIT_SECONDS, type Question, validateQuiz } from "../shared/quiz";
import type { Accounts } from "./accounts";
import type { Connections } from "./connections";
import { HttpError, siteOrigin } from "./http";
import { resourceMetadataPath } from "./oauth";
import { type FetchPicture, PictureRefused } from "./pictures";
import { RateLimiter } from "./rateLimit";
import type { Quizzes } from "./quizzes";

/** Room for a quiz at the editor's limits. */
const MAX_REQUEST_BYTES = 512 * 1024;
/** A picture for every question of a full quiz, and no more for a while: they are other sites'. */
const PICTURES_PER_WINDOW = 100;
const PICTURE_WINDOW_MS = 10 * 60 * 1000;

export interface McpContext {
  accounts: Accounts;
  connections: Connections;
  quizzes: Quizzes;
  revision: string;
  fetchPicture: FetchPicture;
  now: () => number;
}

const answer = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });
const refuse = (text: string) => ({ isError: true, content: [{ type: "text" as const, text }] });
const readOnly = { readOnlyHint: true, openWorldHint: false };
const adds = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const overwrites = { ...adds, destructiveHint: true };

/** Why a change is not made, in words for the assistant. */
class Refused extends Error {}

const words = texts.mcp;
const refusals: Partial<Record<string, string>> = {
  "not-found": texts.errors["not-found"],
  forbidden: words.notYours,
  "quiz-changed": words.changed,
};

/** A question as an assistant writes it: as it reads one. */
const writtenQuestion = z.object({
  question: z.string().describe(words.question),
  answers: z.array(z.object({ text: z.string(), correct: z.boolean() })).describe(words.answers),
  timeLimitSeconds: z.number().optional().describe(words.timeLimit),
});
type WrittenQuestion = z.infer<typeof writtenQuestion>;

const asQuestion = ({ question, answers, timeLimitSeconds = DEFAULT_TIME_LIMIT_SECONDS }: WrittenQuestion, imageId?: string): Question => ({
  text: question,
  answers: answers.map((answer) => answer.text),
  // Not exactly one is none the rules accept.
  correctIndex: answers.filter((answer) => answer.correct).length === 1 ? answers.findIndex((answer) => answer.correct) : -1,
  timeLimitSeconds,
  ...(imageId === undefined ? {} : { imageId }),
});

/** The editor's rules, and its words for what breaks them. */
function checked(title: string, description: string, questions: Question[], written: WrittenQuestion[] = []) {
  const result = validateQuiz({ title, description, questions });
  if (result.ok) return result.quiz;
  const { problem } = result;
  const several = problem.field === "correct" && (written[problem.question]?.answers.filter((a) => a.correct).length ?? 0) > 1;
  throw new Refused(several ? words.onlyOneCorrect(problem.question + 1) : describeProblem(problem));
}

export function createMcp({ accounts, connections, quizzes, revision, fetchPicture, now }: McpContext) {
  const pictures = new RateLimiter(PICTURES_PER_WINDOW, PICTURE_WINDOW_MS);
  function serverFor(user: User, connectionId: number, canChange: boolean): McpServer {
    /** Runs a tool, telling the assistant why it is refused and nothing of what broke. */
    async function attempt(work: () => unknown) {
      connections.used(connectionId);
      try {
        return answer(await work());
      } catch (error) {
        if (error instanceof Refused) return refuse(error.message);
        if (error instanceof PictureRefused) return refuse(words.picture.refused[error.reason]);
        const refusal = error instanceof HttpError ? refusals[error.code] : undefined;
        if (refusal) return refuse(refusal);
        // The assistant gets the message of what is thrown, so the real one stays here.
        console.error(error);
        throw new Error(texts.unknownError);
      }
    }
    /** For what only a connection that may change things does. */
    const change = (work: () => unknown) =>
      attempt(() => {
        if (!canChange) throw new Refused(words.readOnly);
        return work();
      });
    /** The quiz, if it is the creator's own to change. */
    const own = (id: number) => {
      const quiz = quizzes.get(id, user);
      if (!quiz.canEdit) throw new HttpError(403, "forbidden");
      return quiz;
    };
    const quizId = z.number().int().describe(words.read.id);

    const server = new McpServer({ name: "Kohaat", version: revision });

    server.registerTool(
      "list_quizzes",
      { title: texts.mcp.list.title, description: texts.mcp.list.description, inputSchema: z.object({}), annotations: readOnly },
      async () =>
        attempt(() => ({
          quizzes: quizzes.list(user).map(({ id, title, questionCount, own, shared, ownerName }) =>
            own ? { id, title, questionCount, own, shared } : { id, title, questionCount, own, ...(ownerName ? { madeBy: ownerName } : {}) },
          ),
        })),
    );

    server.registerTool(
      "read_quiz",
      { title: words.read.title, description: words.read.description, inputSchema: z.object({ id: quizId }), annotations: readOnly },
      async ({ id }) =>
        attempt(() => {
          const quiz = quizzes.get(id, user);
          return {
            title: quiz.title,
            description: quiz.description,
            version: quiz.version,
            questions: quiz.questions.map(({ text, answers, correctIndex, timeLimitSeconds, imageId }, position) => ({
              number: position + 1,
              question: text,
              answers: answers.map((answerText, index) => ({ text: answerText, correct: index === correctIndex })),
              timeLimitSeconds,
              hasPicture: imageId !== undefined,
            })),
          };
        }),
    );

    server.registerTool(
      "create_quiz",
      {
        title: words.create.title,
        description: words.create.description,
        inputSchema: z.object({
          title: z.string().describe(words.quizTitle),
          description: z.string().optional().describe(words.quizDescription),
          questions: z.array(writtenQuestion).optional().describe(words.questions),
        }),
        annotations: adds,
      },
      async ({ title, description = "", questions = [] }) =>
        change(() => {
          const input = checked(title, description, questions.map((question) => asQuestion(question)), questions);
          const { id, title: saved, version } = quizzes.create(input, user);
          return { id, title: saved, version };
        }),
    );

    server.registerTool(
      "update_quiz",
      {
        title: words.update.title,
        description: words.update.description,
        inputSchema: z.object({
          id: quizId,
          version: z.string().describe(words.update.version),
          title: z.string().optional().describe(words.quizTitle),
          description: z.string().optional().describe(words.quizDescription),
          questions: z
            .array(writtenQuestion.extend({ previousNumber: z.number().int().nullable().describe(words.update.previousNumber) }))
            .optional()
            .describe(words.questions),
        }),
        annotations: overwrites,
      },
      async ({ id, version, title, description, questions }) =>
        change(() => {
          const quiz = own(id);
          // Before anything else: the numbers below are those of the version that was read.
          if (quiz.version !== version) throw new Refused(words.changed);
          const written = questions?.map((question, position) => {
            const { previousNumber } = question;
            if (previousNumber === null) return asQuestion(question);
            const previous = quiz.questions[previousNumber - 1];
            if (!previous) throw new Refused(words.noSuchQuestion(position + 1, previousNumber));
            return asQuestion(question, previous.imageId);
          });
          const input = checked(title ?? quiz.title, description ?? quiz.description, written ?? quiz.questions, questions);
          const saved = quizzes.update(id, input, user, version);
          return { id, title: saved.title, version: saved.version };
        }),
    );

    server.registerTool(
      "delete_quiz",
      { title: words.remove.title, description: words.remove.description, inputSchema: z.object({ id: quizId }), annotations: overwrites },
      async ({ id }) =>
        change(() => {
          const { title } = own(id);
          quizzes.delete(id, user);
          return { id, title, deleted: true };
        }),
    );

    server.registerTool(
      "set_picture",
      {
        title: words.picture.title,
        description: words.picture.description,
        inputSchema: z.object({
          id: quizId,
          version: z.string().describe(words.update.version),
          number: z.number().int().describe(words.picture.number),
          url: z.string().describe(words.picture.url),
        }),
        // The one tool that reaches out to the web.
        annotations: { ...overwrites, openWorldHint: true },
      },
      async ({ id, version, number, url }) =>
        change(async () => {
          const quiz = own(id);
          if (quiz.version !== version) throw new Refused(words.changed);
          if (!quiz.questions[number - 1]) throw new Refused(words.picture.noQuestion(number));
          if (!pictures.attempt(String(user.id), now())) throw new Refused(words.picture.tooMany);
          const imageId = await quizzes.saveImage(await fetchPicture(url));
          const questions = quiz.questions.map((question, index) => (index === number - 1 ? { ...question, imageId } : question));
          // The version again: the quiz may have been changed while the picture was fetched.
          const saved = quizzes.update(id, { ...quiz, questions }, user, version);
          return { id, title: saved.title, number, version: saved.version };
        }),
    );

    for (const [name, sharing, shared] of [
      ["share_quiz", words.share, true],
      ["unshare_quiz", words.unshare, false],
    ] as const) {
      server.registerTool(
        name,
        { title: sharing.title, description: sharing.description, inputSchema: z.object({ id: quizId }), annotations: adds },
        async ({ id }) =>
          change(() => {
            const { title } = own(id);
            quizzes.setShared(id, shared, user);
            return { id, title, shared };
          }),
      );
    }

    return server;
  }

  const handler = createMcpHandler((context) => {
    const { user, connectionId, canChange } = context.authInfo!.extra as { user: User; connectionId: number; canChange: boolean };
    return serverFor(user, connectionId, canChange);
  });

  /** An assistant that is not, or no longer, let in is told where to ask. */
  function unauthorized(request: Request, hadToken: boolean): Response {
    const error = hadToken ? 'error="invalid_token", ' : "";
    return new Response("Unauthorized", {
      status: 401,
      headers: { "WWW-Authenticate": `Bearer ${error}resource_metadata="${siteOrigin(request)}${resourceMetadataPath}"` },
    });
  }

  // No check of Origin: a request is let in by its bearer token only, which no other site's page has.
  return async (request: Request): Promise<Response> => {
    const token = /^Bearer (.+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1];
    const connection = token ? connections.authenticate(token) : undefined;
    const user = connection ? accounts.find(connection.userId) : undefined;
    if (!token || !connection || !user) return unauthorized(request, token !== undefined);
    if (Number(request.headers.get("Content-Length") ?? 0) > MAX_REQUEST_BYTES) return new Response("Too large", { status: 413 });
    return handler.fetch(request, {
      authInfo: {
        token,
        clientId: connection.clientId,
        scopes: [],
        expiresAt: Math.floor(connection.expiresAt / 1000),
        extra: { user: { ...user, isAdmin: false }, connectionId: connection.connectionId, canChange: connection.canChange },
      },
    });
  };
}
