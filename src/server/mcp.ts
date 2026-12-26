/**
 * The MCP server: what a connected AI assistant can read. It reads as the creator who let it
 * in, but never as the administrator, so others' private quizzes reach no AI company.
 */
import { McpServer, createMcpHandler } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { texts } from "../client/texts";
import type { User } from "../shared/api";
import type { Accounts } from "./accounts";
import type { Connections } from "./connections";
import { HttpError, siteOrigin } from "./http";
import { resourceMetadataPath } from "./oauth";
import type { Quizzes } from "./quizzes";

const MAX_REQUEST_BYTES = 64 * 1024;

export interface McpContext {
  accounts: Accounts;
  connections: Connections;
  quizzes: Quizzes;
  revision: string;
}

const answer = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });
const notFound = { isError: true, content: [{ type: "text" as const, text: texts.errors["not-found"] }] };
const readOnly = { readOnlyHint: true, openWorldHint: false };

export function createMcp({ accounts, connections, quizzes, revision }: McpContext) {
  function serverFor(user: User, connectionId: number): McpServer {
    const server = new McpServer({ name: "Kohaat", version: revision });

    server.registerTool(
      "list_quizzes",
      { title: texts.mcp.list.title, description: texts.mcp.list.description, inputSchema: z.object({}), annotations: readOnly },
      async () => {
        connections.used(connectionId);
        return answer({
          quizzes: quizzes.list(user).map(({ id, title, questionCount, own, shared, ownerName }) =>
            own ? { id, title, questionCount, own, shared } : { id, title, questionCount, own, ...(ownerName ? { madeBy: ownerName } : {}) },
          ),
        });
      },
    );

    server.registerTool(
      "read_quiz",
      {
        title: texts.mcp.read.title,
        description: texts.mcp.read.description,
        inputSchema: z.object({ id: z.number().int().describe(texts.mcp.read.id) }),
        annotations: readOnly,
      },
      async ({ id }) => {
        connections.used(connectionId);
        let quiz;
        try {
          quiz = quizzes.get(id, user);
        } catch (error) {
          if (error instanceof HttpError && error.code === "not-found") return notFound;
          // The assistant gets the message of what is thrown, so the real one stays here.
          console.error(error);
          throw new Error(texts.unknownError);
        }
        return answer({
          title: quiz.title,
          description: quiz.description,
          questions: quiz.questions.map(({ text, answers, correctIndex, timeLimitSeconds, imageId }) => ({
            question: text,
            answers: answers.map((answerText, index) => ({ text: answerText, correct: index === correctIndex })),
            timeLimitSeconds,
            hasPicture: imageId !== undefined,
          })),
        });
      },
    );

    return server;
  }

  const handler = createMcpHandler((context) => {
    const { user, connectionId } = context.authInfo!.extra as { user: User; connectionId: number };
    return serverFor(user, connectionId);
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
        extra: { user: { ...user, isAdmin: false }, connectionId: connection.connectionId },
      },
    });
  };
}
